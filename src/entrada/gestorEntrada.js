// Gestor de entrada: mouse, teclado y táctil producen las MISMAS acciones.
// Emite: 'seleccionar'(idEntidad), 'solicitarEvento'(idEntidad, evento), 'solicitarTransicion'(t_avanzar_X | t_agregar_vagon), 'pausa', 'inspector',
// 'velocidad'(1|2|4|8), 'supervisor' (tecla S: modo manual) y 'cerrar'. Fase 2: 'markov' (M), 'log' (L), 'exportar' (E),
// 'enfriamiento' (F) y 'calor' (H). Las escenas escuchan estas acciones; nunca leen el teclado por su cuenta.
export class GestorEntrada extends Phaser.Events.EventEmitter {
  // Mientras la consola de reparación recibe texto, los atajos se ignoran (Esc sigue cerrando).
  bloqueado = false;

  // Conecta las teclas de una escena: P pausa, I inspector, 1, 2, 4 y 8 velocidad, S supervisor, Esc cerrar,
  // M panel de Markov, L últimos eventos del log, E exportar el log, F enfriamiento controlado, H mapa de calor.
  conectarTeclado(scene) {
    const kb = scene.input.keyboard;
    const libre = (f) => () => { if (!this.bloqueado) f(); };
    const mapa = [
      ['P', libre(() => this.pausa())],
      ['I', libre(() => this.inspector())],
      ['ONE', libre(() => this.velocidad(1))],
      ['TWO', libre(() => this.velocidad(2))],
      ['FOUR', libre(() => this.velocidad(4))],
      ['EIGHT', libre(() => this.velocidad(8))],
      ['S', libre(() => this.supervisor())],
      ['M', libre(() => this.markov())],
      ['L', libre(() => this.log())],
      ['E', libre(() => this.exportar())],
      ['F', libre(() => this.enfriamiento())],
      ['H', libre(() => this.calor())],
      ['ESC', () => this.cerrar()],
    ];
    for (const [tecla, accion] of mapa) kb.addKey(tecla).on('down', accion);
  }

  // alterno = clic derecho o Mayús+clic: abre el HUD en lugar de la acción rápida.
  seleccionar(idEntidad, alterno = false) { this.emit('seleccionar', idEntidad, alterno); }
  solicitarEvento(idEntidad, evento) { this.emit('solicitarEvento', idEntidad, evento); }
  solicitarTransicion(nombre) { this.emit('solicitarTransicion', nombre); }
  pausa() { this.emit('pausa'); }
  inspector() { this.emit('inspector'); }
  velocidad(v) { this.emit('velocidad', v); }
  supervisor() { this.emit('supervisor'); }
  cerrar() { this.emit('cerrar'); }
  markov(id = null) { this.emit('markov', id); }
  log() { this.emit('log'); }
  exportar() { this.emit('exportar'); }
  enfriamiento() { this.emit('enfriamiento'); }
  calor() { this.emit('calor'); }
}
