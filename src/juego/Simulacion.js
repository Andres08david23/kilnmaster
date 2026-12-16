// Simulación del juego: une el núcleo formal (autómatas, reloj) con las reglas del GDD.
// No depende del motor gráfico: las escenas SOLO leen su estado y le envían solicitudes.
// Todo cambio de estado de una máquina pasa por δ (Automata.ejecutar).
import { Automata } from '../sed/automata.js';
import { Reloj } from '../sed/reloj.js';
import { Aleatorio } from '../sed/aleatorio.js';
import { Lenguaje } from '../sed/lenguaje.js';
import { componer, supervisor } from '../sed/composicion.js';
import { RedPetri } from '../sed/redPetri.js';
import { colorRadar } from '../sed/cobertura.js';
import { Emisor } from './emisor.js';
import { POSICIONES, siguiente } from './circuito.js';
import { SEMILLA, DURACION_TURNO, METAS, PASO_K_MS, SEMILLA_MARKOV, UMBRAL_RIESGO, TIEMPO_CARGA, TIEMPO_CLASIFICAR, TIEMPO_REPARACION_AUTO } from '../config.js';
import { CadenaMarkov } from '../sed/markov.js';
import markovJSON from '../sed/modelos/markov/estado_termico.json' with { type: 'json' };
import vagonF2JSON from '../sed/modelos/vagon_fase2.json' with { type: 'json' };
import vagonJSON from '../sed/modelos/vagon.json' with { type: 'json' };
import maquinaJSON from '../sed/modelos/maquina_simple.json' with { type: 'json' };
import recetaJSON from '../sed/modelos/receta_termica.json' with { type: 'json' };
import especJSON from '../sed/modelos/vagon_especificacion.json' with { type: 'json' };
import redN1JSON from '../sed/modelos/red_n1.json' with { type: 'json' };
import redN2JSON from '../sed/modelos/red_n2.json' with { type: 'json' };

// Tiempos del GDD (sección 7), en segundos de simulación, por turno.
export const TURNO = {
  1: { mediaFalla: 120, cocer: 6 }, // las fallas paran toda la línea, por eso son menos frecuentes
  2: { mediaFalla: 90, cocer: 7 },
  3: { mediaFalla: 60, cocer: 8 },
};
export const OPERACION = { molienda: 6, extrusora: 8, cortadora: 5 }; // de iniciar (I) a terminar (T)
export const PAUSA_REINICIO = 1; // s entre terminar e iniciar de nuevo (inicio automático)
// Puntaje del GDD (sección 6), en puntos.
export const PUNTOS = { lote: 100, produccion: 10, quebrado: -50, repararVagon: 30, palabraInvalida: -10, ayuda: -20, intentoBloqueado: -5 };
// Puntaje de la Fase 2 (GDD, sección 14.5): calidad de la carga y decisiones con el panel de Markov.
export const PUNTOS_F2 = { conforme: 15, anticipado: 20, enfriamientoATiempo: 10, vagonReserva: -40, dimensionado: 10 };
// Actividades del Event Log en orden normativo (docs/log.md) y la que aparece cuando un vagón se quiebra.
export const ACTIVIDADES = ['Cargar_vagon', 'Entrar_Z1', 'Precalentar', 'Cocer', 'Enfriar', 'Salir_horno', 'Clasificar_ladrillo', 'Descargar'];
export const ACTIVIDAD_REPARAR = 'Reparar_vagon';
const RECURSO_ZONA = { Z1: 'Zona_1', Z2: 'Zona_2', Z3: 'Zona_3', Z4: 'Zona_4' };
// Actividad que termina cuando la cadena sale de cada fase térmica.
const ACTIVIDAD_FASE = { Precalentando: 'Precalentar', Cociendo: 'Cocer', Enfriando: 'Enfriar' };
// Zona donde termina cada fase: el vagón solo puede salir de ella cuando la cadena ya muestreó el avance.
const SALIDA_FASE = { Z1: 'Precalentando', Z3: 'Cociendo', Z4: 'Enfriando' };
// Letras de la receta térmica y el evento del vagón que ejecuta cada una.
// Zona del circuito donde se ejecuta cada evento del vagón (corrección de playtest ⚠: un lote exige una vuelta completa).
export const ZONA_EVENTO = { precalentar: ['Z1'], cocer: ['Z2', 'Z3'], enfriar: ['Z4'], descargar: ['R1'] };
export const MAPA_RECETA = { P: 'precalentar', C: 'cocer', E: 'enfriar' };

// Logros del GDD (sección 10), con condición verificable.
export const LOGROS = {
  primerLote: 'Primer lote',
  ceroQuebrados: 'Cero quebrados',
  recetaPerfecta: 'Receta perfecta',
  esquive: 'Esquivé el bloqueo',
  supervisorProbado: 'Supervisor probado',
  turnoFinal: 'Turno final',
};
// Logros nuevos de la Fase 2 (GDD, sección 14.6).
export const LOGROS_F2 = {
  anticipado: 'Me anticipé',
  enfriamientoSabio: 'Enfriamiento sabio',
  pValidada: 'P validada',
  bitacora: 'Bitácora completa',
};

export class Simulacion extends Emisor {
  constructor({ semilla = SEMILLA, turno = 1, autoIniciar = true, autoReparar = false, supervisor: conSupervisor = true, logros = new Set(), zonas = false,
    fase2 = false, semillaMarkov = SEMILLA_MARKOV, enfriamientoControlado = false, sinTurno = false, vagones = 5, pasoAutomatico = true } = {}) {
    super();
    this.fase2 = fase2; // Fase 2: cadena de Markov por vagón, casos del Event Log y reglas de avance por fase térmica
    this.sinTurno = sinTurno; // modo rápido: el turno no termina a los 180 s
    this.pasoAutomatico = pasoAutomatico; // true: el reloj del núcleo programa el paso k; false: lo marca el TimerEvent de Phaser
    this.modeloVagon = fase2 ? vagonF2JSON : vagonJSON;
    this.turno = turno;
    this.params = TURNO[turno];
    this.autoIniciar = autoIniciar;
    this.zonas = zonas; // true en el juego: cada evento del vagón solo se ejecuta en su zona
    this.autoReparar = autoReparar; // solo para pruebas y demostraciones: en el juego repara el jugador
    this.reloj = new Reloj();
    this.az = new Aleatorio(semilla);
    this.registro = []; // bitácora de eventos ejecutados
    this.puntos = 0;
    this.meta = METAS[turno];
    this.logros = logros; // conjunto compartido entre turnos
    this.terminado = false;
    this.estadisticas = { quebrados: 0, fallasReparadas: 0 };
    // Supervisor de secuencia del vagón: el estado prohibido es Quebrado. En modo manual se apaga.
    this.supervisorActivo = conSupervisor;
    this.supervisorVagon = supervisor(vagonJSON, ['Quebrado']);
    this.composicion = componer(vagonJSON, especJSON); // G1 ‖ G2: vagón con su especificación
    this.intentosBloqueados = 0;
    this.lenguaje = new Lenguaje(recetaJSON);
    this.maquinas = new Map();
    for (const id of ['molienda', 'extrusora', 'cortadora']) {
      this.maquinas.set(id, { id, tipo: 'maquina', automata: new Automata({ ...maquinaJSON, nombre: id }), duracion: OPERACION[id], terminados: 0 });
    }
    this.vagones = [];
    for (let i = 1; i <= 5; i++) {
      this.vagones.push({ id: `vagon${i}`, tipo: 'vagon', automata: new Automata({ ...this.modeloVagon, nombre: `vagon${i}` }) });
    }
    // Red de Petri del circuito: los vagones siguen a los tokens. N2 (con el lugar Cupo) si el supervisor está activo.
    // Posición inicial: vagon1..vagon5 en Z1, Z2, Z3, Z4 y R1 (marcado M0).
    this.posicion = new Map();
    this.vagones.forEach((v, i) => this.posicion.set(v.id, POSICIONES[i]));
    this.red = new RedPetri(conSupervisor ? redN2JSON : redN1JSON);
    this.verde = this._copiaEstadoRed(); // último marcado "verde" (para reintentar tras un deadlock)
    this.colorPrevio = this.colorRadar();
    this.bloqueada = null; // se llena con { marcado, secuencia } al llegar a un deadlock
    this.reloj.manejador = (ev, t) => this._atender(ev, t);
    if (fase2) this._iniciarFase2(semillaMarkov, enfriamientoControlado, semilla);
    if (fase2 && vagones < 5) this._retirarVagones(5 - vagones);
  }

  // Escenario de dimensionamiento (Fase 2): menos vagones en el circuito. Se retiran desde R1 hacia atrás y la red
  // arranca con esas posiciones libres (Vagon_X = 0, Libre_X = 1). Vagon_nuevo sigue en el patio.
  _retirarVagones(n) {
    const M = [...this.red.M];
    for (let i = 0; i < n; i++) {
      const v = this.vagones.pop();
      const pos = this.posicion.get(v.id);
      this.posicion.delete(v.id);
      M[this.red.indiceP(`Vagon_${pos}`)] = 0;
      M[this.red.indiceP(`Libre_${pos}`)] = 1;
    }
    this.red.reiniciar(M);
    this.verde = this._copiaEstadoRed();
  }

  // ---- Fase 2: cadena de Markov del estado térmico de cada vagón ----
  _iniciarFase2(semillaMarkov, enfriamientoControlado, semilla) {
    this.semillaMarkov = semillaMarkov;
    this.semillaPartida = semilla;
    this.azMarkov = new Aleatorio(semillaMarkov); // todo el azar de la cadena sale de aquí (nada de Math.random)
    this.rngMarkov = () => this.azMarkov.siguiente();
    this.markovJSON = markovJSON;
    this.conteoMarkov = CadenaMarkov.conteoVacio(markovJSON.estados.length); // n_ij de todas las cadenas de la partida
    this.cadenaRef = new CadenaMarkov(markovJSON, () => 0, { conteo: this.conteoMarkov }); // teoría y estimación (no muestrea)
    this.k = 0; // paso discreto de la cadena
    this.pasoK = PASO_K_MS / 1000;
    this.enfriamientoControlado = !!enfriamientoControlado;
    this.siguienteCaso = 1;
    this.casosAbiertos = 0;
    this.casosCerrados = 0;
    this.f2 = {
      resultados: { Conforme: 0, Fisurado: 0, Sobrecocido: 0 },
      pasosHorno: [], // pasos de cadena por carga hasta salir del horno
      pasosUtiles: [], // pasos sin retención (comparables con t)
      ciclos: [], // tiempo de ciclo de los casos cerrados (s de simulación)
      esperaZona: { Z1: 0, Z2: 0, Z3: 0, Z4: 0, R1: 0, R2: 0 }, // s que los vagones listos esperaron un token
      visitas: { Precalentando: 0, Cociendo: 0, Enfriando: 0 },
      anticipados: 0, enfriamientosATiempo: 0, reservas: 0,
    };
  }

  // Matriz y cadena de referencia para el panel (P vigente con la decisión del jugador).
  get varianteMarkov() { return this.enfriamientoControlado ? 'enfriamiento_controlado' : null; }

  setEnfriamientoControlado(on) {
    this.enfriamientoControlado = !!on;
    this.emit('enfriamiento', { activo: this.enfriamientoControlado });
  }

  // Riesgo de que la carga del vagón se dañe en k pasos con la matriz efectiva (retenida si ya está lista y esperando).
  riesgoVagon(id, k = 3) {
    const v = this.entidad(id);
    if (!v || !v.cadena || v.cadena.absorbida) return 0;
    const M = v.cadena.matriz(v.cadena.k, this.varianteMarkov);
    const efectiva = v.cadena.pendiente !== null || this._zonaSiguienteOcupada(v) ? v.cadena.matrizRetenida(M) : M;
    return v.cadena.riesgo(k, v.cadena.i, efectiva);
  }

  _zonaSiguienteOcupada(v) {
    const pos = this.posicion.get(v.id);
    if (!SALIDA_FASE[pos]) return false;
    return !!this.vagonEn(siguiente(pos));
  }

  // Vagón con mayor riesgo en 3 pasos (para el indicador del HUD).
  vagonMasRiesgoso() {
    let mejor = null;
    for (const v of this.vagones) {
      const r = this.riesgoVagon(v.id);
      if (v.cadena && !v.cadena.absorbida && (!mejor || r > mejor.riesgo)) mejor = { id: v.id, riesgo: r, estado: v.cadena.estado, pendiente: v.cadena.estadoPendiente };
    }
    return mejor;
  }

  // El panel se abrió sobre este vagón: si su riesgo supera el umbral, queda "avisado" (para el logro Me anticipé).
  marcarAviso(id) {
    const v = this.entidad(id);
    if (v && v.cadena && this.riesgoVagon(id) >= UMBRAL_RIESGO) v.avisado = true;
  }

  // Un paso k de todas las cadenas, en el orden fijo de this.vagones (la semilla reproduce la partida).
  pasoMarkov() {
    if (!this.fase2) return [];
    this.k++;
    const cambios = [];
    for (const v of this.vagones) {
      if (v.ucPendiente && v.automata.puede(v.ucPendiente)) { const ev = v.ucPendiente; v.ucPendiente = null; this._ejecutar(v, ev, false); }
      const c = v.cadena;
      if (!c || c.absorbida) continue;
      c.variante = this.varianteMarkov;
      const fase = c.estado;
      const r = c.paso(true);
      v.pasosHorno = (v.pasosHorno || 0) + 1;
      if (!r.retenido || r.listo) v.pasosUtiles = (v.pasosUtiles || 0) + 1; // pasos sin contar la espera por token
      this.f2.visitas[fase] = (this.f2.visitas[fase] || 0) + 1;
      if (r.listo) {
        v.listoDesde = this.reloj.ahora; v.listoZona = this.posicion.get(v.id);
        if (v.caso && v.caso.abiertas[ACTIVIDAD_FASE[fase]]) this._actFin(v, ACTIVIDAD_FASE[fase], fase);
      }
      if (r.peligro) {
        if (v.caso) {
          if (v.caso.abiertas[ACTIVIDAD_FASE[fase]]) this._actFin(v, ACTIVIDAD_FASE[fase], c.estado);
          v.caso.atributos.fallo = c.estado;
          v.caso.atributos.instanteDanoSim = this.reloj.ahora;
        }
        const ev = markovJSON.eventosFase1[c.estado];
        if (v.automata.puede(ev)) this._ejecutar(v, ev, false); // evento NO controlable: pasa por δ
        else v.ucPendiente = ev; // δ no lo acepta todavía: queda para el siguiente paso
        this.emit('markovPeligro', { id: v.id, estado: c.estado, k: this.k });
      }
      cambios.push({ id: v.id, ...r });
      this.emit('markov', { id: v.id, ...r, k: this.k });
    }
    this.emit('pasoMarkov', { k: this.k, cambios });
    return cambios;
  }

  // Regla de la Fase 2 sobre la red: un vagón solo sale de la última zona de una fase cuando la cadena ya muestreó el avance.
  motivoEsperaAvance(id) {
    if (!this.fase2) return null;
    const v = this.entidad(id);
    if (!v) return null;
    const pos = this.posicion.get(id);
    if (pos === 'R2' && v.cargando) return 'el operario está cargando el vagón';
    if (pos === 'R1' && v.clasificando) return 'el operario está clasificando los ladrillos';
    const c = v.cadena;
    if (c && !c.absorbida && SALIDA_FASE[pos] === c.estado && c.pendiente === null) {
      return `la carga sigue en ${c.estado} (cadena de Markov): espera el siguiente paso k`;
    }
    return null;
  }

  // ---- Fase 2: casos y actividades del Event Log (los emite el núcleo; el registrador solo los anota) ----
  _abrirCaso(v) {
    const id = `VAG-${String(this.siguienteCaso++).padStart(4, '0')}`;
    const recursoVagon = `Vagon_${v.id.replace('vagon', '')}`;
    v.caso = { id, vagon: recursoVagon, inicio: this.reloj.ahora, abiertas: {}, atributos: { vagon: recursoVagon, semilla: this.semillaMarkov, franja: `Turno_${this.turno}`, vagones: this.vagones.length, enfriamiento: this.enfriamientoControlado ? 'controlado' : 'normal' } };
    this.casosAbiertos++;
    this.emit('casoAbierto', { caso: id, t: this.reloj.ahora, atributos: v.caso.atributos });
  }

  _cerrarCaso(v, completo) {
    if (!v.caso) return;
    for (const a of Object.keys(v.caso.abiertas)) this._actFin(v, a, v.cadena ? v.cadena.estado : '');
    const c = v.caso;
    this.casosAbiertos--;
    if (completo) { this.casosCerrados++; this.f2.ciclos.push(this.reloj.ahora - c.inicio); }
    this.emit('casoCerrado', { caso: c.id, t: this.reloj.ahora, completo, atributos: c.atributos });
    v.caso = null;
  }

  _actInicio(v, actividad, recurso, markov = '') {
    if (!v.caso) return;
    v.caso.abiertas[actividad] = true;
    this.emit('actividad', { caso: v.caso.id, actividad, fase: 'inicio', t: this.reloj.ahora, recurso, markov });
  }

  _actFin(v, actividad, markov = '') {
    if (!v.caso || !v.caso.abiertas[actividad]) return;
    delete v.caso.abiertas[actividad];
    this.emit('actividad', { caso: v.caso.id, actividad, fase: 'fin', t: this.reloj.ahora, markov });
  }

  _actInstante(v, actividad, recurso, markov = '') {
    this._actInicio(v, actividad, recurso, markov);
    this._actFin(v, actividad, markov);
  }

  _estadoMarkov(v) { return v.cadena ? v.cadena.estado : ''; }

  // Consecuencias de mover un vagón (después de disparar t_avanzar_X en la red).
  _despuesDeMoverF2(v, de, a) {
    const c = v.cadena;
    if (c && c.pendiente !== null && SALIDA_FASE[de]) {
      if (v.listoDesde !== undefined) { this.f2.esperaZona[de] += this.reloj.ahora - v.listoDesde; v.listoDesde = undefined; }
      c.realizar();
    }
    if (de === 'R2') {
      if (v.listoDesde !== undefined) { this.f2.esperaZona.R2 += this.reloj.ahora - v.listoDesde; v.listoDesde = undefined; }
      this._actInstante(v, 'Entrar_Z1', v.caso ? v.caso.vagon : '', '');
    } else if (de === 'Z4') {
      if (c) {
        this.f2.pasosHorno.push(v.pasosHorno || 0);
        this.f2.pasosUtiles.push(v.pasosUtiles || 0);
      }
      this._actInstante(v, 'Salir_horno', v.caso ? v.caso.vagon : '', this._estadoMarkov(v));
      v.clasificando = true; v.clasificado = false;
      this._actInicio(v, 'Clasificar_ladrillo', 'Operario', this._estadoMarkov(v));
      this.reloj.programarEn(TIEMPO_CLASIFICAR, { tipo: 'clasificacionLista', id: v.id });
    } else if (de === 'R1') {
      // llega a R2, el patio de carga: termina el caso anterior si quedó abierto y empieza uno nuevo
      if (v.caso) this._cerrarCaso(v, false);
      v.cadena = null; v.clasificado = false; v.avisado = false; v.pasosHorno = 0; v.pasosUtiles = 0;
      this._abrirCaso(v);
      v.cargando = true;
      this._actInicio(v, 'Cargar_vagon', 'Operario', '');
      this.reloj.programarEn(TIEMPO_CARGA, { tipo: 'cargaLista', id: v.id });
    }
    if (a === 'R1' && de === 'patio') { v.cadena = null; }
  }

  // Consecuencias de un evento del autómata del vagón en la Fase 2.
  _despuesDeVagonF2(v, evento, de, a) {
    if (this._reparando) return; // los eventos de la palabra de reparación no abren actividades ni cadenas
    const pos = this.posicion.get(v.id);
    if (evento === 'precalentar') {
      v.cadena = new CadenaMarkov(markovJSON, this.rngMarkov, { conteo: this.conteoMarkov });
      v.cadena.variante = this.varianteMarkov;
      v.pasosHorno = 0; v.pasosUtiles = 0; v.listoDesde = undefined;
      this._actInicio(v, 'Precalentar', RECURSO_ZONA[pos] || pos, 'Precalentando');
    } else if (evento === 'cocer' && de === 'Precalentado') {
      this._actInicio(v, 'Cocer', RECURSO_ZONA[pos] || pos, this._estadoMarkov(v));
    } else if (evento === 'enfriar' && de === 'Cocido') {
      if (v.caso) v.caso.atributos.enfriamiento = this.enfriamientoControlado ? 'controlado' : 'normal';
      v.enfriamientoControlado = this.enfriamientoControlado;
      this._actInicio(v, 'Enfriar', RECURSO_ZONA[pos] || pos, this._estadoMarkov(v));
    } else if (evento === 'descargar') {
      this._actInstante(v, 'Descargar', 'Operario', v.caso ? v.caso.atributos.resultado || '' : '');
      this._cerrarCaso(v, !!(v.caso && v.clasificado));
      v.cadena = null; v.clasificado = false;
    }
    if (a === 'Quebrado') {
      v.tQuebrado = this.reloj.ahora;
      if (v.caso) {
        v.caso.atributos.quebrado = true;
        // las actividades térmicas abiertas terminan cuando la carga se quiebra
        for (const act of ['Precalentar', 'Cocer', 'Enfriar']) if (v.caso.abiertas[act]) this._actFin(v, act, this._estadoMarkov(v));
        this._actInicio(v, ACTIVIDAD_REPARAR, 'Operario', this._estadoMarkov(v));
      }
    }
  }

  // Clasificación terminada: el resultado es el estado absorbente de la cadena.
  _clasificar(v) {
    v.clasificando = false; v.clasificado = true;
    const c = v.cadena;
    const resultado = c ? c.estado : 'Sin_coccion';
    if (v.caso) v.caso.atributos.resultado = resultado;
    this._actFin(v, 'Clasificar_ladrillo', resultado);
    if (this.f2.resultados[resultado] !== undefined) this.f2.resultados[resultado]++;
    if (resultado === 'Conforme') {
      this.sumar(PUNTOS_F2.conforme, 'carga conforme');
      if (v.avisado) { this.f2.anticipados++; this.sumar(PUNTOS_F2.anticipado, 'fallo anticipado con el panel'); this._logro('anticipado'); }
      if (v.enfriamientoControlado) {
        this.f2.enfriamientosATiempo++;
        this.sumar(PUNTOS_F2.enfriamientoATiempo, 'enfriamiento controlado a tiempo');
        if (this.f2.enfriamientosATiempo >= 3) this._logro('enfriamientoSabio');
      }
    }
    this.emit('clasificacion', { id: v.id, resultado, caso: v.caso && v.caso.id });
  }

  // Calculadora de dimensionamiento (panel, pestaña Largo plazo): con t y B de la cadena vigente.
  dimensionar(lotes) {
    const a = this.cadenaRef.absorcion(this.cadenaRef.matriz(0, this.varianteMarkov));
    const B = a.B[0];
    const rep = lotes * (B[1] + B[2]);
    return { lotes, conformes: lotes * B[0], fisurados: lotes * B[1], sobrecocidos: lotes * B[2], reparaciones: rep, t: a.t[0], segundosHorno: a.t[0] * this.pasoK, reservasRecomendadas: rep >= 1 ? 1 : 0 };
  }

  // Compra de un vagón de reserva: devuelve el token Vagon_nuevo al patio (recurso de la red de Petri de la Fase 1).
  comprarVagonReserva() {
    const i = this.red.indiceP('Vagon_nuevo');
    if (this.red.M[i] >= 1) return { ok: false, razon: 'ya hay un vagón de reserva en el patio (k = 1)' };
    const M = [...this.red.M]; M[i] = 1;
    this.red.reiniciar(M);
    this.f2.reservas++;
    this.sumar(PUNTOS_F2.vagonReserva, 'vagón de reserva comprado');
    this.emit('reserva', { tokens: 1 });
    this.emit('radar', this.colorRadar());
    return { ok: true };
  }

  // El jugador exportó el Event Log (logro Bitácora completa con al menos 20 casos cerrados).
  exportado(casosCerrados) {
    if (casosCerrados >= 20) this._logro('bitacora');
  }

  // Logro "P validada": chi-cuadrado no rechaza P con al menos 100 transiciones observadas.
  revisarChi() {
    const r = this.cadenaRef.chiCuadrado();
    if (r.n >= 100 && !r.rechaza) this._logro('pValidada');
    return r;
  }

  // Política automática del GDD (modo rápido "Generar log"): un jugador ideal que hace la acción que toca
  // y avanza en cuanto puede. Repara los vagones quebrados con una palabra de L tras TIEMPO_REPARACION_AUTO.
  politicaAutomatica() {
    let hizo = true, vueltas = 0;
    while (hizo && vueltas++ < 20) {
      hizo = false;
      for (const v of [...this.vagones]) {
        if (v.automata.estado === 'Quebrado') {
          if (!v.reparacionProgramada) { v.reparacionProgramada = true; this.reloj.programarEn(TIEMPO_REPARACION_AUTO, { tipo: 'repararAuto', id: v.id }); }
          continue;
        }
        const a = this.accionSiguiente(v.id);
        if (!a) continue;
        if (a.tipo === 'evento' && a.etiqueta !== '⏳') { if (this.solicitar(v.id, a.evento).ok) hizo = true; }
        else if (a.tipo === 'avanzar' && this.red.habilitada(a.transicion) && !this.motivoEsperaAvance(v.id)) {
          if (this.solicitarTransicion(a.transicion).ok) hizo = true;
        }
      }
    }
  }

  // ---- Red de Petri: tokens y disparos ----
  // Vagón que ocupa una posición del circuito (o null).
  vagonEn(pos) {
    for (const [id, p] of this.posicion) if (p === pos) return this.entidad(id);
    return null;
  }

  // Disparo pedido por el jugador. nombre: 't_avanzar_Z1'... o 't_agregar_vagon'.
  // Devuelve { ok, razon, mover }. Solo el núcleo (RedPetri) cambia el marcado.
  solicitarTransicion(nombre) {
    if (this.bloqueada) return { ok: false, razon: 'el circuito está bloqueado (deadlock)' };
    if (nombre === 't_agregar_vagon' && this.supervisorActivo) {
      // N2: el lugar Cupo (M = 0) nunca tiene token; el supervisor lo explica y el intento cuesta puntos.
      const razon = this.motivoAgregar();
      this.intentosBloqueados++;
      this._logro('supervisorProbado');
      this.sumar(PUNTOS.intentoBloqueado, 'intento bloqueado');
      this.emit('transicionBloqueada', { transicion: nombre, razon, supervisor: true });
      return { ok: false, bloqueado: true, razon };
    }
    if (this.fase2 && nombre.startsWith('t_avanzar_')) {
      const quien = this.vagonEn(nombre.replace('t_avanzar_', ''));
      const espera = quien && this.motivoEsperaAvance(quien.id);
      if (espera) {
        this.emit('transicionBloqueada', { transicion: nombre, razon: espera, markov: true });
        return { ok: false, razon: espera, espera: true };
      }
    }
    if (!this.red.habilitada(nombre)) {
      const m = this.red.motivoBloqueo(nombre);
      let razon = `${nombre} no está habilitada`;
      if (m) razon = m.tipo === 'falta_token' ? `falta un token en ${m.lugar}` : `capacidad k = 1 de ${m.lugar}`;
      this.emit('transicionBloqueada', { transicion: nombre, razon, motivo: m });
      return { ok: false, razon, motivo: m };
    }
    const antes = [...this.red.M];
    const hab = this.red.conflictos();
    this.red.disparar(nombre);
    let mov = null;
    if (nombre === 't_agregar_vagon') {
      const id = `vagon${this.vagones.length + 1}`;
      const v = { id, tipo: 'vagon', automata: new Automata({ ...this.modeloVagon, nombre: id }) };
      this.vagones.push(v);
      this.posicion.set(id, 'R1');
      mov = { id, de: 'patio', a: 'R1', nuevo: true };
    } else {
      const de = nombre.replace('t_avanzar_', '');
      const v = this.vagonEn(de);
      const a = siguiente(de);
      this.posicion.set(v.id, a);
      mov = { id: v.id, de, a };
      if (this.fase2) this._despuesDeMoverF2(v, de, a);
    }
    const info = { transicion: nombre, antes, despues: [...this.red.M], conflictos: hab, ...mov };
    this.emit('ficha', info);
    this._despuesDeFicha();
    if (this.red.esMuerto()) this._deadlock();
    return { ok: true, ...info };
  }

  _despuesDeFicha() {
    const color = this.colorRadar();
    if (color === 'verde') this.verde = this._copiaEstadoRed();
    // Logro "Esquivé el bloqueo": el radar pasa de amarillo a verde sin llegar a rojo
    if (!this.supervisorActivo && this.colorPrevio === 'amarillo' && color === 'verde') {
      this.esquivados = (this.esquivados || 0) + 1;
      this._logro('esquive');
    }
    this.colorPrevio = color;
    this.emit('radar', color);
  }

  // Disparo de t_agregar_vagon bloqueado por el supervisor (lugar Cupo): descuenta puntos como un intento bloqueado.
  motivoAgregar() {
    return 'Cupo = 0: vagones ≤ posiciones − 1';
  }

  // ---- Radar del Árbol de Cobertura y reintento ----
  // Color del radar con la regla de habilitación vigente (N1 o N2), explorando 3 disparos.
  colorRadar() { return colorRadar(this.red, this.red.M, 3); }

  _copiaEstadoRed() {
    return { M: [...this.red.M], pos: [...this.posicion], vagones: this.vagones.length, supervisor: this.supervisorActivo };
  }

  // Ecuación de estado sin aplicar el disparo: M_k = M_{k-1} + Aᵀ · u_k (para el Inspector, "Probar disparo").
  probarDisparo(nombre) {
    const r = this.red, i = r.indiceT(nombre);
    const u = r.transiciones.map((_, j) => (j === i ? 1 : 0));
    const ATu = r.M.map((_, p) => r.A[i][p]);
    const Mk = r.siguienteMarcado(r.M, i);
    const habilitada = r.habilitada(i);
    const motivo = habilitada ? null : r.motivoBloqueo(i);
    return { transicion: r.transiciones[i].nombre, u, ATu, Mk, Mk1: [...r.M], habilitada, motivo, color: colorRadar(r, Mk, 3) };
  }

  // Vuelve al último marcado verde (o, si activa=true, además enciende el supervisor) y reanuda el reloj.
  reintentar(activarSupervisor = false) {
    const v = this.verde;
    this.vagones.length = v.vagones;
    this.posicion = new Map(v.pos);
    this.red = new RedPetri(v.supervisor ? redN2JSON : redN1JSON);
    this.red.reiniciar(v.M);
    this.supervisorActivo = v.supervisor;
    this.bloqueada = null;
    if (this.fase2) {
      // las posiciones vuelven atrás: los casos abiertos quedan incompletos y las cargas se reinician
      for (const x of this.vagones) { this._cerrarCaso(x, false); x.cadena = null; x.cargando = false; x.clasificando = false; x.listoDesde = undefined; }
    }
    this.emit('reintento', this._copiaEstadoRed());
    if (activarSupervisor) this.setSupervisor(true);
    this.emit('radar', this.colorRadar());
    this.reloj.reanudar();
  }

  _deadlock() {
    const secuencia = this.red.historial.map((h) => h.transicion);
    this.bloqueada = { marcado: this.red.marcado(), secuencia };
    this.reloj.pausar();
    this.emit('deadlock', this.bloqueada);
  }

  // Marcado actual en una estructura legible: { lugar: tokens }.
  marcado() { return this.red.marcado(); }

  // Eventos controlables que el supervisor deshabilita para esa entidad en su estado actual:
  // lista de { evento, razon }. Se completa en el paso del supervisor.
  deshabilitados(id) {
    const e = this.entidad(id);
    if (!this.supervisorActivo || !e || e.tipo !== 'vagon') return [];
    return this.supervisorVagon.deshabilitados.get(e.automata.estado) || [];
  }

  // Razón por la que un evento del vagón no se puede ejecutar en su posición actual (o null si sí).
  fueraDeZona(id, evento) {
    const e = this.entidad(id);
    if (!this.zonas || !e || e.tipo !== 'vagon' || !ZONA_EVENTO[evento]) return null;
    const pos = this.posicion.get(id);
    if (ZONA_EVENTO[evento].includes(pos)) return null;
    return `${evento} se ejecuta en ${ZONA_EVENTO[evento].join(' o ')} (el vagón está en ${pos})`;
  }

  // Qué hace un clic sobre un vagón (juego rápido): la acción que toca en su estado si está en la estación correcta
  // (precalentar en Z1, cocer en Z2/Z3, enfriar en Z4, descargar en R1); si no, avanzar a la siguiente posición.
  // Un vagón Quebrado no tiene acción rápida: se repara desde su HUD.
  accionSiguiente(id) {
    const e = this.entidad(id);
    if (!e || e.tipo !== 'vagon') return null;
    const estado = e.automata.estado, pos = this.posicion.get(id);
    if (estado === 'Quebrado') return { tipo: 'hud', etiqueta: 'R' };
    const porEstado = { Crudo: 'precalentar', Precalentado: 'cocer', Cocido: 'enfriar', Enfriado: 'descargar' };
    const ev = porEstado[estado];
    if (ev && (!this.zonas || ZONA_EVENTO[ev].includes(pos))) {
      const espera = (ev === 'cocer' || ev === 'enfriar') && this.reloj.ahora < (e.ocupadoHasta || 0);
      return { tipo: 'evento', evento: ev, etiqueta: espera ? '⏳' : { precalentar: 'P', cocer: 'C', enfriar: 'E', descargar: 'D' }[ev] };
    }
    const espera = this.motivoEsperaAvance(id);
    if (espera) return { tipo: 'espera', etiqueta: '⏳', razon: espera };
    return { tipo: 'avanzar', transicion: `t_avanzar_${pos}`, etiqueta: e.cadena && e.cadena.pendiente !== null ? '▶!' : '▶' };
  }

  setSupervisor(activo) {
    activo = !!activo;
    if (activo !== this.supervisorActivo) {
      // N1 y N2 comparten los 13 primeros lugares; Cupo (último de N2) vale 0 en M0.
      const M = this.red.M.slice(0, 13);
      this.red = new RedPetri(activo ? redN2JSON : redN1JSON);
      this.red.reiniciar(activo ? [...M, 0] : M);
      this.supervisorActivo = activo;
      if (this.colorRadar() === 'verde') this.verde = this._copiaEstadoRed();
      this.emit('radar', this.colorRadar());
    }
    this.supervisorActivo = activo;
    this.emit('supervisor', this.supervisorActivo);
  }

  // Estado de la composición G1 ‖ G2 para un vagón (con el supervisor activo los dos van sincronizados).
  estadoComposicion(id) {
    return this.estadoCompuesto(id);
  }

  estadoCompuesto(id) {
    const e = this.entidad(id);
    return `${e.automata.estado}|${e.automata.estado}`;
  }

  entidad(id) {
    return this.maquinas.get(id) || this.vagones.find((v) => v.id === id) || null;
  }

  // Arranca la planta: las máquinas empiezan su primer ciclo.
  iniciar() {
    // Reloj discreto: un paso k cada PASO_K_MS. En la partida lo marca el Phaser.Time.TimerEvent de la escena Planta;
    // en el modo rápido y en las pruebas (sin Phaser) lo programa el calendario del reloj del núcleo.
    if (this.fase2 && this.pasoAutomatico) this.reloj.programarEn(this.pasoK, { tipo: 'pasoK' });
    if (this.autoIniciar) {
      let k = 0;
      for (const m of this.maquinas.values()) this.reloj.programarEn(0.5 + 0.5 * k++, { tipo: 'iniciar', id: m.id });
    }
  }

  // Enciende o apaga la línea de producción (molienda → extrusora → cortadora).
  // Apagada: cada máquina termina el ciclo que tiene en curso y se queda en Lista. Encendida: vuelven a arrancar.
  setLinea(on) {
    on = !!on;
    if (this.autoIniciar === on) return;
    this.autoIniciar = on;
    if (on) {
      let k = 0;
      for (const m of this.maquinas.values()) if (m.automata.estado === 'Lista') this.reloj.programarEn(0.5 + 0.5 * k++, { tipo: 'iniciar', id: m.id });
    }
    this.emit('linea', { activa: on });
  }

  avanzar(dt) {
    const r = this.reloj.avanzar(dt);
    if (!this.terminado && !this.sinTurno && this.reloj.ahora >= DURACION_TURNO) this._terminarTurno();
    return r;
  }

  // Fin del turno: compara los puntos con la meta y calcula los logros que dependen del turno completo.
  _terminarTurno() {
    this.terminado = true;
    if (this.fase2) this.revisarChi(); // logro P validada al cerrar el turno
    const exito = this.puntos >= this.meta && !this.bloqueada;
    if (this.estadisticas.quebrados === 0) this._logro('ceroQuebrados');
    if (this.turno === 3 && exito) this._logro('turnoFinal');
    const produccion = [...this.maquinas.values()].reduce((a, m) => a + m.terminados, 0);
    this.emit('finTurno', {
      turno: this.turno, puntos: this.puntos, meta: this.meta, exito,
      produccion, fallasReparadas: this.estadisticas.fallasReparadas, intentosBloqueados: this.intentosBloqueados,
      quebrados: this.estadisticas.quebrados, deadlocksEvitados: this.esquivados || 0, logros: [...this.logros],
      fase2: this.fase2 ? this.resumenFase2() : null,
    });
  }

  _logro(clave) {
    if (this.logros.has(clave)) return;
    this.logros.add(clave);
    this.emit('logro', { clave, nombre: LOGROS[clave] || LOGROS_F2[clave] });
  }

  // Resumen de la Fase 2 para Resultados: casos, ciclo medio, resultados frente a B y pasos frente a t.
  resumenFase2() {
    const f = this.f2, a = this.cadenaRef.absorcion(this.cadenaRef.matriz(0, this.varianteMarkov));
    const tot = f.resultados.Conforme + f.resultados.Fisurado + f.resultados.Sobrecocido;
    const media = (l) => (l.length ? l.reduce((x, y) => x + y, 0) / l.length : 0);
    return {
      casosCerrados: this.casosCerrados, casosAbiertos: this.casosAbiertos, k: this.k,
      cicloMedio: media(f.ciclos), resultados: { ...f.resultados }, totalClasificados: tot,
      B: a.B[0], t: a.t[0], pasosMedios: media(f.pasosHorno), pasosUtilesMedios: media(f.pasosUtiles),
      chi: this.cadenaRef.chiCuadrado(), esperaZona: { ...f.esperaZona }, anticipados: f.anticipados,
    };
  }

  // Solicitud del jugador (o del inicio automático): ejecutar un evento controlable en una entidad.
  // Devuelve { ok, razon }. Nunca cambia el estado directamente: pasa por δ.
  solicitar(id, evento) {
    const e = this.entidad(id);
    if (!e) return { ok: false, razon: 'entidad desconocida' };
    if (!e.automata.puede(evento)) {
      return { ok: false, razon: `δ(${e.automata.estado}, ${evento}) no está definida` };
    }
    if (!e.automata.esControlable(evento)) return { ok: false, razon: `${evento} no es controlable` };
    const zona = this.fueraDeZona(id, evento);
    if (zona) return { ok: false, razon: zona };
    const bloqueo = this.deshabilitados(id).find((d) => d.evento === evento);
    if (bloqueo) {
      // El supervisor impide el evento: no se ejecuta, se registra el intento y se descuentan puntos.
      this.intentosBloqueados++;
      this._logro('supervisorProbado');
      this.sumar(PUNTOS.intentoBloqueado, 'intento bloqueado');
      this.emit('intentoBloqueado', { id, evento, razon: bloqueo.razon });
      return { ok: false, bloqueado: true, razon: bloqueo.razon };
    }
    if (e.tipo === 'vagon' && (evento === 'cocer' || evento === 'enfriar') && this.reloj.ahora < (e.ocupadoHasta || 0)) {
      // Un ciclo de cocción C dura 6, 7 u 8 s según el turno (GDD, sección 7): hasta que termina no se enfría ni se vuelve a cocer.
      const faltan = (e.ocupadoHasta - this.reloj.ahora).toFixed(1);
      return { ok: false, razon: `cocción en curso: faltan ${faltan} s` };
    }
    if (this.fase2 && e.tipo === 'vagon' && evento === 'descargar' && e.clasificando) {
      return { ok: false, razon: 'el operario está clasificando los ladrillos' };
    }
    if (e.tipo === 'vagon' && evento === 'limpiar_vagon') {
      return { ok: false, razon: 'limpiar_vagon solo se ejecuta desde la consola de reparación (palabra de L)' };
    }
    this._ejecutar(e, evento, true);
    if (e.tipo === 'vagon' && evento === 'cocer' && e.automata.estado === 'Cocido') e.ocupadoHasta = this.reloj.ahora + this.params.cocer;
    return { ok: true };
  }

  sumar(delta, motivo) {
    this.puntos += delta;
    this.emit('puntos', { delta, motivo, total: this.puntos });
  }

  _ejecutar(e, evento, porJugador = false) {
    const de = e.automata.estado;
    const a = e.automata.ejecutar(evento);
    const reg = { t: this.reloj.ahora, entidad: e.id, evento, de, a, porJugador };
    this.registro.push(reg);
    this.emit('cambio', e, reg);
    if (e.tipo === 'vagon' && this.fase2) this._despuesDeVagonF2(e, evento, de, a);
    if (e.tipo === 'vagon') {
      if (a === 'Quebrado') { e.intentosReparacion = 0; this.estadisticas.quebrados++; this.sumar(PUNTOS.quebrado, 'vagón quebrado'); this.emit('alerta', { tipo: 'quebrado', id: e.id }); }
      if (evento === 'descargar') { this._logro('primerLote'); e.lotes = (e.lotes || 0) + 1; this.sumar(PUNTOS.lote, 'lote completado'); this.emit('lote', e); }
    }
    if (e.tipo === 'maquina') this._despuesDeMaquina(e, evento);
    return reg;
  }

  // Programación de las consecuencias en el reloj (duraciones y eventos no controlables con la semilla).
  _despuesDeMaquina(m, evento) {
    if (evento === 'iniciar') {
      const tFalla = this.az.exponencial(this.params.mediaFalla);
      if (tFalla < m.duracion) this.reloj.programarEn(tFalla, { tipo: 'fallar', id: m.id });
      else this.reloj.programarEn(m.duracion, { tipo: 'terminar', id: m.id });
    } else if (evento === 'terminar') {
      m.terminados++;
      this.sumar(PUNTOS.produccion, `${m.id} terminó`);
      this.emit('produccion', m);
      if (this.autoIniciar) this.reloj.programarEn(PAUSA_REINICIO, { tipo: 'iniciar', id: m.id });
    } else if (evento === 'fallar') {
      this.emit('alerta', { tipo: 'falla', id: m.id });
      if (this.autoReparar) this.reloj.programarEn(8, { tipo: 'reparar', id: m.id });
    } else if (evento === 'reparar') {
      this.estadisticas.fallasReparadas++;
      if (this.autoIniciar) this.reloj.programarEn(PAUSA_REINICIO, { tipo: 'iniciar', id: m.id });
    }
  }

  // Consola de reparación: el jugador escribe una palabra w de la receta térmica. Si w ∈ L se ejecutan, cada uno
  // por δ, limpiar_vagon y los eventos de w; el vagón queda en Enfriado. Si w ∉ L el vagón sigue Quebrado.
  repararVagon(id, palabra) {
    const e = this.entidad(id);
    if (!e || e.tipo !== 'vagon') return { ok: false, razon: 'no es un vagón' };
    if (e.automata.estado !== 'Quebrado') return { ok: false, razon: 'el vagón no está quebrado' };
    const r = this.lenguaje.evaluar(palabra);
    if (!r.pertenece) {
      e.intentosReparacion = (e.intentosReparacion || 0) + 1;
      this.sumar(PUNTOS.palabraInvalida, 'palabra inválida');
      const res = { ok: false, razon: `la palabra "${palabra}" no pertenece a L`, evaluacion: r };
      this.emit('reparacion', { id, palabra, ...res });
      return res;
    }
    this._reparando = true;
    this._ejecutar(e, 'limpiar_vagon', true);
    for (const c of palabra) this._ejecutar(e, MAPA_RECETA[c], true);
    this._reparando = false;
    if (this.fase2) {
      e.reparacionProgramada = false;
      if (e.cadena && e.cadena.absorbida) e.ucPendiente = null;
      this._actFin(e, ACTIVIDAD_REPARAR, this._estadoMarkov(e));
    }
    this.sumar(PUNTOS.repararVagon, 'vagón reparado');
    if (!e.intentosReparacion) this._logro('recetaPerfecta'); // primer intento
    const res = { ok: true, evaluacion: r };
    this.emit('reparacion', { id, palabra, ...res });
    return res;
  }

  // Ayuda de la consola: muestra la expresión regular de la ficha y cuesta puntos.
  pedirAyuda() {
    this.sumar(PUNTOS.ayuda, 'ayuda de la consola');
    return this.lenguaje.dfa.expresion;
  }

  nuevoLenguaje() {
    return new Lenguaje(recetaJSON);
  }

  _atender(ev, t) {
    if (ev.tipo === 'pasoK') { this.pasoMarkov(); this.reloj.programarEn(this.pasoK, ev); return; }
    if (ev.tipo === 'cargaLista' || ev.tipo === 'clasificacionLista' || ev.tipo === 'repararAuto') {
      const v = this.entidad(ev.id);
      if (!v) return;
      if (ev.tipo === 'cargaLista') { v.cargando = false; v.listoDesde = this.reloj.ahora; this._actFin(v, 'Cargar_vagon', ''); }
      else if (ev.tipo === 'clasificacionLista') this._clasificar(v);
      else if (v.automata.estado === 'Quebrado') this.repararVagon(v.id, 'PCE');
      this.emit('cambio', v, { evento: ev.tipo });
      return;
    }
    const e = this.entidad(ev.id);
    if (!e || !e.automata.puede(ev.tipo)) return; // el estado cambió y el evento ya no aplica
    if (ev.tipo === 'iniciar' && e.tipo === 'maquina') {
      if (!this.autoIniciar) return; // línea apagada: se cancelan los arranques pendientes
      // Si alguna máquina de la línea está en Falla, el resto termina su ciclo pero no arranca otro hasta que se repare.
      if ([...this.maquinas.values()].some((m) => m.automata.estado === 'Falla')) {
        this.reloj.programarEn(1, ev);
        return;
      }
    }
    this._ejecutar(e, ev.tipo, false);
  }
}
