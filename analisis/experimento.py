"""Validación cruzada del registro y métricas térmicas en minutos de planta."""
from collections import Counter
import json
from pathlib import Path
import xml.etree.ElementTree as ET

import numpy as np
import pandas as pd

RESULTADOS = ("Conforme", "Fisurado", "Sobrecocido")
FASES = ("Precalentar", "Cocer", "Enfriar")


def validar_registro(ruta, df):
    raiz = ET.parse(Path(ruta).with_suffix(".xes")).getroot()
    trazas = {}
    eventos = 0
    for tr in raiz.findall("{*}trace"):
        atributos = {a.get("key"): a.get("value") for a in tr if a.get("key")}
        caso = atributos["concept:name"]
        if caso in trazas:
            raise ValueError(f"Traza duplicada: {caso}")
        pares = Counter()
        for ev in tr.findall("{*}event"):
            campos = {a.get("key"): a.get("value") for a in ev}
            pares[(campos["concept:name"], campos["lifecycle:transition"],
                   pd.Timestamp(campos["time:timestamp"]), campos["org:resource"])] += 1
            eventos += 1
        trazas[caso] = atributos, pares
    if set(trazas) != set(df.Case_ID) or len(trazas) < 200 or len(df) < 1000:
        raise ValueError("Revisar los casos del CSV/XES y los mínimos del laboratorio")
    modos, semillas, flotas, usados, danos = set(), set(), set(), set(), {}
    for caso, tr in df.groupby("Case_ID"):
        at, pares = trazas[caso]
        tr = tr.sort_values(["Timestamp_Inicio", "Timestamp_Fin"], kind="stable")
        resultado = tr.iloc[-1].Markov_State
        ok = (tr.iloc[0].Activity == "Cargar_vagon" and tr.iloc[-1].Activity == "Descargar"
              and resultado in RESULTADOS and at["resultado"] == resultado and at["completo"] == "true"
              and tr.loc[tr.Activity == "Clasificar_ladrillo", "Markov_State"].tolist() == [resultado]
              and tr.Lifecycle.eq("complete").all() and tr.Timestamp_Inicio.notna().all()
              and tr.Timestamp_Fin.ge(tr.Timestamp_Inicio).all()
              and not (tr.Timestamp_Inicio < tr.Timestamp_Fin.shift()).any())
        esperados = Counter()
        for r in tr.itertuples():
            esperados[(r.Activity, "start", r.Timestamp_Inicio, r.Resource_ID)] += 1
            esperados[(r.Activity, "complete", r.Timestamp_Fin, r.Resource_ID)] += 1
        if not ok or pares != esperados:
            raise ValueError(f"CSV/XES incoherente en {caso}")
        modos.add(at["enfriamiento"])
        semillas.add(int(at["semilla"]))
        usados.add(at["vagon"])
        if "vagones" in at:
            flotas.add(int(at["vagones"]))
        if "instante_dano" in at:
            instante = pd.Timestamp(at["instante_dano"])
            reparacion = tr.loc[tr.Activity == "Reparar_vagon", "Timestamp_Inicio"]
            if resultado == "Conforme" or len(reparacion) != 1 or not tr.iloc[0].Timestamp_Inicio <= instante <= reparacion.iloc[0]:
                raise ValueError(f"Instante de daño incoherente en {caso}")
            danos[caso] = instante
    if len(modos) != 1 or len(semillas) != 1 or len(flotas) > 1:
        raise ValueError("La comparación térmica requiere un escenario constante por log")
    config = dict(enfriamiento=modos.pop(), semilla=semillas.pop(),
                  vagones=flotas.pop() if flotas else len(usados), eventos_xes=eventos)
    return config, danos


def teoria(modo):
    modelo = json.loads(Path("src/sed/modelos/markov/estado_termico.json").read_text(encoding="utf-8"))
    estados = modelo["estados"]
    P = np.array(modelo["P"])
    if modo == "controlado":
        for estado, fila in modelo["variantes"]["enfriamiento_controlado"].items():
            P[estados.index(estado)] = fila
    elif modo != "normal":
        raise ValueError(f"Enfriamiento desconocido: {modo}")
    a = modelo["absorbentes"]
    t = [i for i in range(len(P)) if i not in a]
    sistema = np.eye(len(t)) - P[np.ix_(t, t)]
    B = np.linalg.solve(sistema, P[np.ix_(t, a)])
    pasos = np.linalg.solve(sistema, np.ones(len(t)))
    return dict(estados=estados, P=P.tolist(), B=B.tolist(), t=pasos.tolist(),
                dano=float(B[0, [a.index(i) for i in modelo["peligrosos"]]].sum()))


def esperas_por_caso(df, danos):
    filas = []
    for caso, tr in df.groupby("Case_ID"):
        tr = tr.sort_values(["Timestamp_Inicio", "Timestamp_Fin"], kind="stable")
        resultado = tr.iloc[-1].Markov_State
        reparacion = tr.loc[tr.Activity == "Reparar_vagon"]
        instante = danos.get(caso)
        origen = "sin daño"
        if not reparacion.empty:
            i = tr.index.get_loc(reparacion.index[0])
            previa = tr.iloc[i - 1]
            origen = "servicio" if previa.Markov_State in RESULTADOS[1:] else "espera"
            if instante is None:  # Registros históricos sin marca explícita
                instante = previa.Timestamp_Fin if origen == "servicio" else reparacion.iloc[0].Timestamp_Inicio
        anterior = posterior = 0.
        actividades = list(tr.itertuples())
        for prev, actual in zip(actividades, actividades[1:]):
            if prev.Activity not in (*FASES, "Entrar_Z1", "Reparar_vagon"):
                continue
            inicio, fin = prev.Timestamp_Fin, actual.Timestamp_Inicio
            corte = fin if instante is None else min(fin, max(inicio, instante))
            anterior += (corte - inicio).total_seconds() / 60
            posterior += (fin - corte).total_seconds() / 60
        filas.append(dict(caso=caso, resultado=resultado, origen_dano=origen,
                          espera_previa_min=anterior, espera_posterior_min=posterior,
                          espera_horno_min=anterior + posterior))
    return pd.DataFrame(filas).set_index("caso")
