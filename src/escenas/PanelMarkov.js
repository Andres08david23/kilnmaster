// Panel analítico de la cadena de Markov (tecla M). Escena superpuesta de 640x400 que NO pausa la simulación.
// Base de la Fase 2: por ahora es un panel vacío; las pestañas se completan en 5.7.3 y 5.7.4.
import { ANCHO, ALTO } from '../config.js';

const W = 640, H = 400;
const X0 = (ANCHO - W) / 2, Y0 = (ALTO - H) / 2 + 14;

export class PanelMarkov extends Phaser.Scene {
  constructor() { super('PanelMarkov'); }

  init(datos) { this.idVagon = (datos && datos.id) || null; }

  create() {
    this.add.rectangle(X0 + W / 2, Y0 + H / 2, W, H, 0x1f1c22, 0.97).setStrokeStyle(2, 0x5a5560);
    this.add.text(X0 + 12, Y0 + 8, 'Cadena de Markov · estado térmico del vagón', { fontFamily: 'monospace', fontSize: '13px', color: '#f1ece4' });
    this.add.text(X0 + W / 2, Y0 + H / 2, '(panel vacío: se completa en 5.7.3)', { fontFamily: 'monospace', fontSize: '12px', color: '#9aa3ad' }).setOrigin(0.5);
    const cerrar = this.add.text(X0 + W - 12, Y0 + 12, '✕ Cerrar (M/Esc)', { fontFamily: 'monospace', fontSize: '10px', color: '#ffffff', backgroundColor: '#a33a3a', padding: { x: 6, y: 3 } }).setOrigin(1, 0).setInteractive({ useHandCursor: true });
    cerrar.on('pointerdown', () => this.scene.stop());
  }
}
