// Registrador de eventos (docs/log.md). Base de la Fase 2: firmas documentadas; se implementa en 5.7.5.
export const COLUMNAS = ['Case_ID', 'Activity', 'Timestamp_Inicio', 'Timestamp_Fin', 'Resource_ID', 'Markov_State', 'Lifecycle'];

export class Registrador {
  // conectar(sim): escucha los casos y actividades que emite el núcleo
  conectar(sim) { this.sim = sim; return this; }
  // filas({ soloCerrados }): una fila por actividad con las columnas de COLUMNAS
  filas() { return []; }
}
