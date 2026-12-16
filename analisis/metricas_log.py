"""Validación y desempeño reproducibles, sin dependencias externas.

No sustituye el descubrimiento ni la conformidad de PM4Py.
"""
import csv
import hashlib
import json
from collections import Counter, defaultdict
from datetime import datetime
from pathlib import Path
from statistics import mean
import xml.etree.ElementTree as ET

RESULTADOS = ('Conforme', 'Fisurado', 'Sobrecocido')
FASES = ('Precalentar', 'Cocer', 'Enfriar')
TRANSITORIOS = ('Precalentando', 'Cociendo', 'Enfriando')
COLUMNAS = ('Case_ID', 'Activity', 'Timestamp_Inicio', 'Timestamp_Fin', 'Resource_ID', 'Markov_State', 'Lifecycle')


def referencia(modelo, controlado=False):
    """Absorción por sustitución inversa para la cadena triangular D.5."""
    p = [list(f) for f in modelo['P']]
    if controlado:
        p[2] = modelo['variantes']['enfriamiento_controlado']['Enfriando'][:]
    if len(p) != 6 or any(len(f) != 6 or min(f) < 0 or abs(sum(f)-1) > 1e-10 for f in p):
        raise ValueError('Matriz térmica inválida')
    if any(p[i][j] for i in range(3) for j in range(i)):
        raise ValueError('Se requiere la cadena triangular D.5')
    if any(p[i] != [int(i == j) for j in range(6)] for i in range(3, 6)):
        raise ValueError('Los tres resultados deben ser absorbentes')
    b, t = [[0.0]*3 for _ in range(3)], [0.0]*3
    for i in reversed(range(3)):
        den = 1-p[i][i]
        if den <= 0:
            raise ValueError('Estado transitorio sin salida')
        t[i] = (1+sum(p[i][j]*t[j] for j in range(i+1, 3)))/den
        for k in range(3):
            b[i][k] = (p[i][k+3]+sum(p[i][j]*b[j][k] for j in range(i+1, 3)))/den
    return {'P': p, 'B': dict(zip(RESULTADOS, b[0])), 't_pasos': t[0],
            't_segundos_sin_bloqueo': t[0]*modelo['pasoSegundosHorno'],
            'alcance': 'Cadena aislada sin retención por recursos; no predice por sí sola el sistema bloqueado.'}


def cargar(ruta, exigir_minimos=True):
    ruta = Path(ruta)
    meta_path = ruta.with_suffix('.meta.json')
    if not meta_path.exists():
        raise ValueError(f'Falta {meta_path}; regenere el log para identificar el experimento.')
    meta = json.loads(meta_path.read_text(encoding='utf-8'))
    if hashlib.sha256(ruta.read_bytes()).hexdigest() != meta['csv_sha256']:
        raise ValueError('El CSV no coincide con la huella del experimento')
    if meta['enfriamiento'] not in ('normal', 'controlado'):
        raise ValueError('Política de enfriamiento desconocida')
    with ruta.open(encoding='utf-8-sig', newline='') as f:
        lector = csv.DictReader(f)
        if tuple(lector.fieldnames or []) != COLUMNAS:
            raise ValueError('Columnas CSV incorrectas')
        filas = list(lector)
    casos = defaultdict(list)
    for n, fila in enumerate(filas):
        if any(not fila[k] for k in ('Case_ID', 'Activity', 'Resource_ID')) or fila['Lifecycle'] != 'complete':
            raise ValueError(f'Fila incompleta: {n+2}')
        fila['inicio'] = datetime.fromisoformat(fila['Timestamp_Inicio'])
        fila['fin'] = datetime.fromisoformat(fila['Timestamp_Fin'])
        if fila['inicio'].tzinfo is None or fila['fin'].tzinfo is None or fila['fin'] < fila['inicio']:
            raise ValueError(f'Marca temporal inválida: {n+2}')
        fila['orden'] = n
        casos[fila['Case_ID']].append(fila)
    if len(casos) != meta['casos'] or len(filas) != meta['actividades']:
        raise ValueError('Conteos distintos de los metadatos')
    if exigir_minimos and (len(casos) < 200 or len(filas) < 1000):
        raise ValueError('Se requieren 200 casos completos y 1000 actividades')
    for caso, traza in casos.items():
        if traza[0]['Activity'] != 'Cargar_vagon' or traza[-1]['Activity'] != 'Descargar':
            raise ValueError(f'Caso sin inicio o cierre: {caso}')
        clas = [r for r in traza if r['Activity'] == 'Clasificar_ladrillo']
        if len(clas) != 1 or clas[0]['Markov_State'] not in RESULTADOS or traza[-1]['Markov_State'] != clas[0]['Markov_State']:
            raise ValueError(f'Resultado final inconsistente: {caso}')
        for anterior, actual in zip(traza, traza[1:]):
            if actual['inicio'] < anterior['fin']:
                raise ValueError(f'Actividades solapadas o desordenadas: {caso}')
    # Verificar que CSV y XES contienen los mismos eventos, incluidos empates temporales.
    root = ET.parse(ruta.with_suffix('.xes')).getroot()
    def atributos(e):
        return {x.attrib.get('key'): x.attrib.get('value') for x in e if 'key' in x.attrib}
    ns = '{http://www.xes-standard.org/}'
    trazas = root.findall(ns+'trace')
    if len(trazas) != len(casos):
        raise ValueError('Conteo de trazas XES distinto del CSV')
    vistos = set()
    for tr in trazas:
        attrs = atributos(tr)
        cid = attrs.get('concept:name')
        if cid not in casos or cid in vistos or attrs.get('completo') != 'true':
            raise ValueError('Caso XES repetido, incompleto o desconocido')
        vistos.add(cid)
        if attrs.get('resultado') != casos[cid][-1]['Markov_State']:
            raise ValueError('Resultado XES distinto del CSV')
        eventos = [atributos(e) for e in tr.findall(ns+'event')]
        completos = Counter((e['concept:name'], e['time:timestamp'], e['org:resource'], e['markov:state'])
                            for e in eventos if e['lifecycle:transition'] == 'complete')
        inicios = Counter((e['concept:name'], e['time:timestamp'], e['org:resource'])
                          for e in eventos if e['lifecycle:transition'] == 'start')
        if len(eventos) != 2*len(casos[cid]) or completos != Counter(
                (r['Activity'], r['Timestamp_Fin'], r['Resource_ID'], r['Markov_State']) for r in casos[cid]) or inicios != Counter(
                (r['Activity'], r['Timestamp_Inicio'], r['Resource_ID']) for r in casos[cid]):
            raise ValueError(f'Eventos CSV/XES distintos: {cid}')
    return filas, casos, meta


def medir(filas, casos, meta):
    actividades, recursos, detalles = defaultdict(list), defaultdict(float), []
    for cid, traza in casos.items():
        espera_horno = espera_previa = espera_reparar = 0.0
        hubo_dano, dano_en_espera = False, False
        for i, r in enumerate(traza):
            prev = traza[i-1] if i else None
            espera = (r['inicio']-prev['fin']).total_seconds()/60 if prev else 0.0
            servicio = (r['fin']-r['inicio']).total_seconds()/60
            actividades[r['Activity']].append((cid, servicio, espera))
            recursos[r['Resource_ID']] += servicio
            # Solo huecos tras una fase térmica terminada con estado transitorio:
            # excluye patio, reparación y esperas posteriores a la absorción.
            exposicion = (prev is not None and prev['Activity'] in FASES and
                          prev['Markov_State'] in TRANSITORIOS and
                          r['Activity'] in ('Cocer', 'Enfriar', 'Salir_horno', 'Reparar_vagon'))
            if exposicion:
                espera_horno += espera
                if not hubo_dano:
                    espera_previa += espera
            if r['Activity'] == 'Reparar_vagon':
                hubo_dano = True
                dano_en_espera = bool(exposicion)
                espera_reparar = espera if exposicion else 0.0
        detalles.append({'caso': cid, 'resultado': traza[-1]['Markov_State'],
                         'espera_horno_min': espera_horno,
                         'espera_previa_resultado_min': espera_previa,
                         'espera_antes_dano_min': espera_reparar,
                         'dano_durante_espera': dano_en_espera,
                         'ciclo_min': (traza[-1]['fin']-traza[0]['inicio']).total_seconds()/60})
    tabla = [{'concept:name': act, 'casos': len({x[0] for x in valores}),
              'servicio_medio': mean(x[1] for x in valores),
              'espera_media': mean(x[2] for x in valores), 'espera_total': sum(x[2] for x in valores)}
             for act, valores in actividades.items()]
    tabla.sort(key=lambda r: (-r['espera_total'], r['concept:name']))
    t0, tf = min(r['inicio'] for r in filas), max(r['fin'] for r in filas)
    duracion = (tf-t0).total_seconds()/60
    grupos = []
    for resultado in RESULTADOS:
        ds = [d for d in detalles if d['resultado'] == resultado]
        grupos.append({'resultado': resultado, 'casos': len(ds), 'porcentaje': len(ds)/len(casos)*100,
                       'espera_media_horno_min': mean(d['espera_horno_min'] for d in ds) if ds else None,
                       'ciclo_medio_min': mean(d['ciclo_min'] for d in ds) if ds else None,
                       'danos_durante_espera': sum(d['dano_durante_espera'] for d in ds)})
    variantes = Counter(tuple(r['Activity'] for r in tr) for tr in casos.values())
    danos = sum(d['resultado'] != 'Conforme' for d in detalles)
    danos_espera = sum(d['dano_durante_espera'] for d in detalles)
    ref = referencia(meta['modelo'], meta['enfriamiento'] == 'controlado')
    uso = max(recursos, key=recursos.get)
    return {'configuracion': meta, 'validacion': {'csv_xes_equivalentes': True, 'casos_completos': True},
            'referencia': ref, 'casos': len(casos), 'eventos': len(filas), 'eventos_xes': 2*len(filas),
            'variantes': len(variantes),
            'top_variantes': [{'casos': n, 'traza': ' -> '.join(v)} for v, n in variantes.most_common()],
            'desempeno': {'tabla': tabla, 'cuello_de_botella': tabla[0]['concept:name'],
                         'espera_total_cuello_min': tabla[0]['espera_total'],
                         'ciclo_medio_min': mean(d['ciclo_min'] for d in detalles),
                         'ciclo_max_min': max(d['ciclo_min'] for d in detalles),
                         'duracion_total_min': duracion, 'casos_por_hora': len(casos)/(duracion/60),
                         'casos_turno_18_min': sum((tr[-1]['fin']-t0).total_seconds() <= 1080 for tr in casos.values()),
                         'recurso_mas_cargado': uso, 'uso_recurso_max_min': recursos[uso],
                         'uso_recursos_min': dict(recursos)},
            'pregunta_guia': {'por_resultado': grupos, 'danos_total': danos,
                             'danos_esperados_por_B': len(casos)*(1-ref['B']['Conforme']),
                             'danos_durante_espera': danos_espera, 'danos_durante_servicio': danos-danos_espera,
                             'alcance': 'Asociación descriptiva; el daño acorta las fases y no demuestra causalidad.'},
            'detalle_casos': detalles}


def guardar(res, prefijo):
    prefijo = Path(prefijo)
    prefijo.parent.mkdir(parents=True, exist_ok=True)
    Path(str(prefijo)+'metricas.json').write_text(json.dumps(res, indent=2, ensure_ascii=False)+'\n', encoding='utf-8')
    for sufijo, filas in [('casos_espera_resultado', res['detalle_casos']),
                          ('desempeno_por_actividad', res['desempeno']['tabla']),
                          ('espera_por_resultado', res['pregunta_guia']['por_resultado'])]:
        with Path(str(prefijo)+sufijo+'.csv').open('w', encoding='utf-8', newline='') as f:
            w = csv.DictWriter(f, fieldnames=list(filas[0]))
            w.writeheader()
            w.writerows(filas)
