// Modo rápido "Generar log" (guía 5.7.6): corre solo el núcleo (sin dibujar la planta) con la política automática
// del GDD hasta CASOS_LOG casos cerrados, con barra de progreso, y descarga el CSV y el XES al terminar.
import { ANCHO, ALTO, CASOS_LOG, SEMILLA_MARKOV } from '../config.js';
import { crearGenerador } from '../juego/generadorLog.js';
import { exportarCSV } from '../telemetria/exportarCSV.js';
import { exportarXES } from '../telemetria/exportarXES.js';
import { descargar, nombreArchivo } from '../telemetria/descarga.js';

const F = (px, color = '#f1ece4') => ({ fontFamily: 'monospace', fontSize: `${px}px`, color, align: 'center' });

export class GenerarLog extends Phaser.Scene {
  constructor() { super('GenerarLog'); }

  init(d) { this.opciones = { casos: CASOS_LOG, vagones: this.registry.get('vagones') || 5, enfriamientoControlado: !!this.registry.get('enfriamientoInicial'), ...(d || {}) }; }

  create() {
    this.add.rectangle(ANCHO / 2, ALTO / 2, ANCHO, ALTO, 0x1c1a1e);
    const o = this.opciones;
    this.add.text(ANCHO / 2, 90, 'Generar Event Log (modo rápido)', F(24, '#ff7a1a')).setOrigin(0.5);
    this.add.text(ANCHO / 2, 130, `${o.casos} casos cerrados · semilla ${SEMILLA_MARKOV} · ${o.vagones} vagones · política automática del GDD${o.enfriamientoControlado ? ' · enfriamiento controlado' : ''}`, F(12, '#cfd3d8')).setOrigin(0.5);
    this.add.rectangle(ANCHO / 2, 220, 500, 26, 0x333333).setStrokeStyle(1, 0x888888);
    this.barra = this.add.rectangle(ANCHO / 2 - 248, 220, 1, 20, 0xe0b21b).setOrigin(0, 0.5);
    this.txt = this.add.text(ANCHO / 2, 260, '', F(13)).setOrigin(0.5);
    this.res = this.add.text(ANCHO / 2, 340, '', F(12, '#cfd3d8')).setOrigin(0.5);
    this.gen = crearGenerador(o);
    this.listo = false;
  }

  update() {
    if (this.listo) return;
    const f = this.gen.avanzar(400); // un trozo por cuadro para que la barra avance
    this.barra.width = Math.max(1, 496 * f);
    this.txt.setText(`${this.gen.cerrados} / ${this.gen.casos} casos cerrados · k = ${this.gen.sim.k} · t = ${this.gen.sim.reloj.ahora.toFixed(0)} s de simulación`);
    if (this.gen.terminado) this.terminar();
  }

  terminar() {
    this.listo = true;
    const reg = this.gen.registrador, sim = this.gen.sim;
    const sufijo = `_${this.opciones.vagones}v${this.opciones.enfriamientoControlado ? '_ctrl' : ''}`;
    descargar(nombreArchivo(sim.semillaMarkov, 'csv', sufijo), exportarCSV(reg.filas({ soloCerrados: true })), 'text/csv;charset=utf-8');
    descargar(nombreArchivo(sim.semillaMarkov, 'xes', sufijo), exportarXES(reg, { soloCerrados: true }), 'application/xml');
    const r = sim.resumenFase2();
    const resultados = reg.resultadosCerrados();
    this.res.setText([
      `Listo: ${reg.contadores.cerrados} casos cerrados, ${reg.filas({ soloCerrados: true }).length} actividades (se descargaron el CSV y el XES)`,
      `Conforme ${resultados.Conforme} · Fisurado ${resultados.Fisurado} · Sobrecocido ${resultados.Sobrecocido}  (B = ${r.B.map(p => p.toFixed(3)).join(' / ')})`,
      `χ² = ${r.chi.chi2.toFixed(2)}, gl = ${r.chi.gl}, p = ${r.chi.valorP.toFixed(3)} → ${r.chi.rechaza ? 'se rechaza P' : 'no se rechaza P'}`,
      '', 'Enter o clic: volver al título',
    ].join('\n'));
    this.input.keyboard.once('keydown-ENTER', () => this.scene.start('Titulo'));
    this.input.once('pointerdown', () => this.scene.start('Titulo'));
  }
}
