import { identificar, tutorial, ranking, menuAbierto } from '../menu/jugador.js';
import { mostrarControlPantalla } from '../entrada/pantallaCompleta.js';
// Pantalla de título: controles, opciones de la Fase 2, botón iniciar y modo rápido "Generar log".
import { ANCHO, ALTO, CASOS_LOG } from '../config.js';

const F = (px, color = '#cfd3d8') => ({ fontFamily: 'monospace', fontSize: `${px}px`, color, align: 'center' });

export class Titulo extends Phaser.Scene {
  constructor() { super('Titulo'); }

  create() {
    mostrarControlPantalla('titulo');
    this.events.once('shutdown', () => mostrarControlPantalla(null));
    this.cameras.main.fadeIn(300, 28, 26, 30);
    if (!this.registry.get('vagones')) this.registry.set('vagones', 5);
    this.add.rectangle(ANCHO / 2, ALTO / 2, ANCHO, ALTO, 0x1c1a1e);
    this.add.text(ANCHO / 2, 60, 'KilnMaster 2.5D', F(40, '#ff7a1a')).setOrigin(0.5);
    this.add.text(ANCHO / 2, 100, 'Horno túnel y planta ladrillera · Fase 2: Cadenas de Markov y Minería de Procesos', F(14, '#f1ece4')).setOrigin(0.5);
    const controles = [
      'Clic en vagón: P·C·E·D o avanzar · clic derecho o Mayús+clic: HUD del autómata',
      'P: pausa   I: inspector de la red   S: supervisor / modo manual   Esc: cerrar   F1: fps',
      '1, 2, 4, 8: velocidad   M: panel de Markov   L: últimos eventos   E: exportar log',
      'F: enfriamiento controlado   H: mapa de calor de esperas',
      'La carga de cada vagón cambia de estado térmico cada paso k (30 s de horno):',
      'si se fisura o se sobrecuece, el vagón se quiebra. Anticípalo con el panel.',
      'Meta: 400, 700 y 1000 puntos en 3 turnos de 180 s sin caer en deadlock',
    ];
    this.add.text(ANCHO / 2, 200, controles.join('\n'), { ...F(13), lineSpacing: 6 }).setOrigin(0.5);
    const boton = (x, y, w, texto, color, fn) => {
      const r = this.add.rectangle(x, y, w, 44, color).setInteractive({ useHandCursor: true });
      const t = this.add.text(x, y, texto, F(16, '#ffffff')).setOrigin(0.5);
      r.on('pointerup', fn);
      return t;
    };
    const iniciar = () => { if (!menuAbierto()) identificar(() => this.scene.start('Planta', { turno: 1 })); };
    boton(ANCHO / 2 - 150, 305, 260, 'Cómo jugar', 0x445b61, () => tutorial());
    boton(ANCHO / 2 + 150, 305, 260, 'Ranking global', 0x445b61, () => ranking());
    boton(ANCHO / 2 - 150, 360, 260, 'INICIAR', 0x2e9e5b, iniciar);
    boton(ANCHO / 2 + 150, 360, 260, `Generar log (${CASOS_LOG} casos)`, 0x3b7dd8, () => this.scene.start('GenerarLog'));
    // Opciones de la partida y del modo rápido (escenarios del análisis: base = 5 vagones; mejorado = 4 vagones)
    const opV = boton(ANCHO / 2 - 150, 430, 260, '', 0x4a5260, () => { this.registry.set('vagones', this.registry.get('vagones') === 5 ? 4 : 5); pintar(); });
    const opE = boton(ANCHO / 2 + 150, 430, 260, '', 0x4a5260, () => { this.registry.set('enfriamientoInicial', !this.registry.get('enfriamientoInicial')); pintar(); });
    const pintar = () => {
      opV.setText(`Vagones en el circuito: ${this.registry.get('vagones')}`);
      opE.setText(`Enfriamiento: ${this.registry.get('enfriamientoInicial') ? 'controlado' : 'normal'}`);
    };
    pintar();
    this.add.text(ANCHO / 2, 480, 'Laboratorio 2: usa 5 vagones y genera un registro con cada opción de enfriamiento.', F(11, '#7d8794')).setOrigin(0.5);
    this.input.keyboard.on('keydown-ENTER', iniciar);
    this.events.once('shutdown', () => this.input.keyboard.off('keydown-ENTER', iniciar));
  }
}
