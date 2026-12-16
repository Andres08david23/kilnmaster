// Registrador de eventos (docs/log.md). Escucha los cambios del NÚCLEO (Simulacion: casos y actividades que salen de
// las transiciones de la red de Petri, los eventos del autómata y los pasos de la cadena de Markov), nunca las escenas.
// Sin Phaser ni DOM. Marcas de tiempo: FECHA_BASE_LOG + tiempo de simulación × ESCALA_TIEMPO, en ISO 8601 con ms.
import { FECHA_BASE_LOG, ESCALA_TIEMPO } from '../config.js';

export const COLUMNAS = ['Case_ID', 'Activity', 'Timestamp_Inicio', 'Timestamp_Fin', 'Resource_ID', 'Markov_State', 'Lifecycle'];

export class Registrador {
  constructor({ fechaBase = FECHA_BASE_LOG, escala = ESCALA_TIEMPO } = {}) {
    this.base = Date.parse(fechaBase);
    this.escala = escala;
    this.casos = new Map(); // Case_ID -> { id, atributos, inicio, fin, completo, cerrado, eventos: [] }
    this.eventos = []; // en orden de inicio: { caso, actividad, inicio, fin, recurso, markovInicio, markov }
    this.abiertas = new Map(); // "caso|actividad" -> evento
    this.desconectar = [];
  }

  // Convierte segundos de simulación en una marca ISO 8601 (nunca la hora del computador).
  marca(t) { return new Date(this.base + Math.round(t * this.escala * 1000)).toISOString(); }

  conectar(sim) {
    const on = (n, f) => this.desconectar.push(sim.on(n, f));
    on('casoAbierto', (d) => this.casos.set(d.caso, { id: d.caso, atributos: { ...d.atributos }, inicio: d.t, fin: null, completo: false, cerrado: false, eventos: [] }));
    on('actividad', (d) => (d.fase === 'inicio' ? this.iniciar(d) : this.terminar(d)));
    on('casoCerrado', (d) => {
      const c = this.casos.get(d.caso);
      if (!c) return;
      c.cerrado = true; c.completo = d.completo; c.fin = d.t; c.atributos = { ...c.atributos, ...d.atributos, completo: d.completo };
    });
    return this;
  }

  iniciar({ caso, actividad, t, recurso, markov }) {
    const c = this.casos.get(caso);
    if (!c) return;
    const ev = { caso, actividad, inicio: t, fin: null, recurso, markovInicio: markov, markov };
    this.eventos.push(ev);
    c.eventos.push(ev);
    this.abiertas.set(`${caso}|${actividad}`, ev);
  }

  terminar({ caso, actividad, t, markov }) {
    const k = `${caso}|${actividad}`;
    const ev = this.abiertas.get(k);
    if (!ev) return;
    ev.fin = t;
    if (markov) ev.markov = markov;
    this.abiertas.delete(k);
  }

  get contadores() {
    let cerrados = 0, abiertos = 0;
    for (const c of this.casos.values()) { if (c.cerrado && c.completo) cerrados++; else if (!c.cerrado) abiertos++; }
    return { abiertos, cerrados, incompletos: this.casos.size - cerrados - abiertos, eventos: this.eventos.length };
  }

  // Últimos n eventos (para la lista de la tecla L).
  ultimos(n = 10) {
    return this.eventos.slice(-n).map((e) => this.fila(e));
  }

  fila(e) {
    return {
      Case_ID: e.caso, Activity: e.actividad,
      Timestamp_Inicio: this.marca(e.inicio), Timestamp_Fin: e.fin === null ? '' : this.marca(e.fin),
      Resource_ID: e.recurso || '', Markov_State: e.markov || '', Lifecycle: e.fin === null ? 'start' : 'complete',
    };
  }

  // Casos que se exportan: todos, o solo los cerrados completos (empiezan en Cargar_vagon y terminan en Descargar).
  casosExportables(soloCerrados = false) {
    return [...this.casos.values()].filter((c) => (soloCerrados ? c.cerrado && c.completo : c.eventos.length > 0));
  }

  resultadosCerrados() {
    const totales = { Conforme: 0, Fisurado: 0, Sobrecocido: 0 };
    for (const caso of this.casosExportables(true)) {
      const resultado = caso.atributos.resultado;
      totales[resultado] = (totales[resultado] || 0) + 1;
    }
    return totales;
  }

  // Filas del log (una por actividad) ordenadas por caso y por inicio.
  filas({ soloCerrados = false } = {}) {
    const out = [];
    for (const c of this.casosExportables(soloCerrados)) {
      const evs = [...c.eventos].sort((a, b) => a.inicio - b.inicio || (a.fin ?? Infinity) - (b.fin ?? Infinity));
      for (const e of evs) out.push(this.fila(e));
    }
    return out;
  }

  // Tiempo de espera acumulado por actividad (inicio − fin de la actividad anterior del caso), para el mapa de calor.
  esperaPorActividad() {
    const res = {};
    for (const c of this.casos.values()) {
      const evs = [...c.eventos].sort((a, b) => a.inicio - b.inicio);
      for (let i = 1; i < evs.length; i++) {
        if (evs[i - 1].fin === null) continue;
        res[evs[i].actividad] = (res[evs[i].actividad] || 0) + Math.max(0, evs[i].inicio - evs[i - 1].fin);
      }
    }
    return res;
  }

  limpiar() { this.desconectar.forEach((f) => f()); this.desconectar = []; }
}
