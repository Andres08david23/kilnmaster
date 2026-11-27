// Hoja de arte de la Fase 2 (guía 5.4): vagón por estado de Markov, maqueta del panel analítico de 640x400,
// indicador de Markov del HUD, contador del log y botón "Exportar Event Log" en sus tres estados.
// Teclas 1 a 3 (o toque en los botones de arriba) cambian de panel. Ábrela con `npx vite` → /hoja-arte-fase2.html.
import { PALETA, hex } from './paleta.js';
import { dibujarVagon } from './maquinas.js';
import { COLOR_MARKOV, ORDEN_RIESGO, ABREV_MARKOV, dibujarInsigniaMarkov, dibujarMapaCalor, dibujarBarras, dibujarBotonExportar, dibujarIndicadorMarkov, AVISO } from './markovArte.js';

// Misma cadena que src/sed/modelos/markov/estado_termico.json (copiada para no depender de importar JSON en la hoja)
const CADENA = {
  nombre: 'Estado_termico_vagon', estados: ['Precalentando', 'Cociendo', 'Enfriando', 'Conforme', 'Fisurado', 'Sobrecocido'],
  pi0: [1, 0, 0, 0, 0, 0], absorbentes: [3, 4, 5], peligrosos: [4, 5],
  P: [[0.3, 0.62, 0, 0, 0.08, 0], [0, 0.25, 0.65, 0, 0.04, 0.06], [0, 0, 0.2, 0.72, 0.08, 0], [0, 0, 0, 1, 0, 0], [0, 0, 0, 0, 1, 0], [0, 0, 0, 0, 0, 1]],
};
// Cálculos mínimos para dibujar la hoja antes de tener src/sed/markov.js (5.7.1). Valores de analisis/resultados_python.json.
function cadenaMinima(c) {
  const mult = (v, M) => M[0].map((_, j) => v.reduce((s, x, i) => s + x * M[i][j], 0));
  const dist = (n, i0) => { let v = c.estados.map((_, i) => (i === i0 ? 1 : 0)); for (let k = 0; k < n; k++) v = mult(v, c.P); return v; };
  return {
    estados: c.estados, P: c.P, i: 0,
    esAbsorbente: (i) => c.absorbentes.includes(i), esPeligroso: (i) => c.peligrosos.includes(i), get absorbida() { return c.absorbentes.includes(this.i); },
    distribucion: (n) => dist(n, 0),
    riesgo: (k, i0) => { const d = dist(k, i0); return d[4] + d[5]; },
    absorcion: () => ({ t: [3.569, 2.417, 1.25], B: [[0.6909, 0.2383, 0.0709], [0.78, 0.14, 0.08], [0.9, 0.1, 0]] }),
    clasificar: () => ({ estados: c.estados.map((e, i) => ({ estado: e, clase: i + 1, absorbente: i >= 3, periodo: 1 })) }),
  };
}
// Muestreo mínimo (transformada inversa) para la comparación de la hoja
function simular(c, rng, vagones) {
  const fin = [0, 0, 0];
  for (let v = 0; v < vagones; v++) {
    let i = 0;
    while (i < 3) { const u = rng(); let acc = 0; for (let j = 0; j < 6; j++) { acc += c.P[i][j]; if (u < acc) { i = j; break; } } }
    fin[i - 3]++;
  }
  return fin;
}
const PANELES = ['Vagón por estado de Markov', 'Panel analítico 640x400', 'HUD: indicador, contador y botón'];
const T = (s, x, y, txt, tam = 12, color = hex(PALETA.texto), o = [0, 0]) => s.add.text(x, y, txt, { fontFamily: 'monospace', fontSize: `${tam}px`, color }).setOrigin(o[0], o[1]);
const VAUT = { Precalentando: 'Precalentado', Cociendo: 'Cocido', Enfriando: 'Enfriado', Conforme: 'Enfriado', Fisurado: 'Quebrado', Sobrecocido: 'Quebrado' };

class Hoja extends Phaser.Scene {
  constructor() { super('Hoja'); this.panel = 0; this.n = 3; }

  create() {
    this.cadena = cadenaMinima(CADENA);
    this.objs = [];
    PANELES.forEach((p, i) => {
      const b = T(this, 12 + i * 250, 10, `${i + 1}. ${p}`, 12, '#ffffff').setBackgroundColor('#3b4a66').setPadding(6, 4).setInteractive({ useHandCursor: true });
      b.on('pointerdown', () => { this.panel = i; this.dibujar(); });
      this.input.keyboard.on(`keydown-${['ONE', 'TWO', 'THREE'][i]}`, () => { this.panel = i; this.dibujar(); });
    });
    this.dibujar();
    this.time.addEvent({ delay: 80, loop: true, callback: () => { if (this.panel === 2) this.dibujar(); } });
  }

  limpiar() { this.objs.forEach((o) => o.destroy()); this.objs = []; }
  keep(o) { this.objs.push(o); return o; }

  dibujar() {
    this.limpiar();
    this.keep(this.add.rectangle(480, 290, 960, 500, PALETA.fondo));
    [this.vagones, this.panelAnalitico, this.hud][this.panel].call(this);
  }

  // Cada estado de Markov una vez sobre el vagón, ordenados de menor a mayor riesgo.
  vagones() {
    const g = this.keep(this.add.graphics());
    T(this, 24, 50, 'Escala de riesgo (P de Fisurado ∪ Sobrecocido en 3 pasos) · insignia = color + ícono · anillo blanco = avance pendiente', 11, '#9aa3ad');
    ORDEN_RIESGO.forEach((e, i) => {
      const x = 100 + i * 150, y = 220;
      const v = this.keep(dibujarVagon(this, 0, 0, VAUT[e], { x, y }));
      v.setDepth(1);
      dibujarInsigniaMarkov(g, x + 22, y - 46, e, { pendiente: e === 'Cociendo' });
      const i0 = CADENA.estados.indexOf(e);
      const r = this.cadena.esAbsorbente(i0) ? (this.cadena.esPeligroso(i0) ? 'absorbente malo' : 'absorbente bueno') : `riesgo(3) = ${this.cadena.riesgo(3, i0).toFixed(3)}`;
      this.keep(T(this, x, y + 40, e, 13, hex(COLOR_MARKOV[e]), [0.5, 0]));
      this.keep(T(this, x, y + 58, `${ABREV_MARKOV[e]} · #${COLOR_MARKOV[e].toString(16).padStart(6, '0')}`, 10, '#cfd3d8', [0.5, 0]));
      this.keep(T(this, x, y + 74, r, 10, '#9aa3ad', [0.5, 0]));
    });
    g.setDepth(2);
    // vagón con riesgo alto: borde amarillo
    const x = 480, y = 430;
    this.keep(dibujarVagon(this, 0, 0, 'Cocido', { x, y })).setDepth(1);
    dibujarInsigniaMarkov(g, x + 22, y - 46, 'Cociendo', { riesgo: true, fase: 0 });
    this.keep(T(this, x + 60, y - 50, 'Riesgo(3) ≥ 25 %: borde amarillo #ffd34a que parpadea\n(vagón detenido cociendo: 27,1 %)', 11, '#ffd34a'));
  }

  // Maqueta del panel 640x400: mapa de calor, barras π(n) con selector, B contra frecuencias y clasificación.
  panelAnalitico() {
    const X0 = 160, Y0 = 70;
    const g = this.keep(this.add.graphics());
    g.fillStyle(0x1f1c22, 1); g.fillRect(X0, Y0, 640, 400); g.lineStyle(2, 0x5a5560, 1); g.strokeRect(X0, Y0, 640, 400);
    this.keep(T(this, X0 + 10, Y0 + 6, 'Panel analítico (640x400) · mapa de calor de P (blanco → rojo, 2 decimales)', 11));
    this.objs.push(...dibujarMapaCalor(this, g, X0 + 6, Y0 + 40, CADENA.P, CADENA.estados, { celda: 40, alto: 24, resaltarFila: 1, fuente: 10 }));
    // barras π(n) n = 0..10 con selector
    this.keep(T(this, X0 + 330, Y0 + 26, `π(n) desde π(0), n = ${this.n}  (clic en n)`, 11, '#ffd34a'));
    for (let i = 0; i <= 10; i++) {
      const b = this.keep(T(this, X0 + 334 + i * 26, Y0 + 44, String(i), 10, '#ffffff').setBackgroundColor(i === this.n ? '#3b7dd8' : '#4a5260').setPadding(4, 2).setInteractive({ useHandCursor: true }));
      b.on('pointerdown', () => { this.n = i; this.dibujar(); });
    }
    const pin = this.cadena.distribucion(this.n);
    this.objs.push(...dibujarBarras(this, g, X0 + 350, Y0 + 72, 270, 110, CADENA.estados.map((e, j) => ({ etiqueta: ABREV_MARKOV[e], valor: pin[j], color: COLOR_MARKOV[e] }))));
    // B teórico contra frecuencias observadas (simulación de 2000 vagones con semilla)
    const a = this.cadena.absorcion();
    let s = 20260101; const rng = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const fin = simular(CADENA, rng, 2000);
    this.keep(T(this, X0 + 330, Y0 + 210, 'B teórico (color) contra frecuencia observada (blanco)', 10, '#ffd34a'));
    this.objs.push(...dibujarBarras(this, g, X0 + 350, Y0 + 230, 270, 100, ['Conforme', 'Fisurado', 'Sobrecocido'].map((e, j) => ({ etiqueta: ABREV_MARKOV[e], valor: a.B[0][j], valor2: fin[j] / 2000, color: COLOR_MARKOV[e] })), { segunda: true }));
    // tabla de clasificación
    const cl = this.cadena.clasificar();
    this.keep(T(this, X0 + 10, Y0 + 210, 'Estado         Clase  Tipo          Periodo', 10, '#ffd34a'));
    cl.estados.forEach((e, i) => this.keep(T(this, X0 + 10, Y0 + 226 + i * 15, `${e.estado.padEnd(14)} ${String(e.clase).padStart(3)}    ${(e.absorbente ? 'absorbente' : 'transitorio').padEnd(13)} ${e.periodo}`, 10, hex(COLOR_MARKOV[e.estado]))));
    this.keep(T(this, X0 + 10, Y0 + 330, `t = N·1 = [${a.t.map((x) => x.toFixed(3)).join(', ')}] pasos\nB(Precalentando) = [${a.B[0].map((x) => x.toFixed(4)).join(', ')}]`, 10, '#cfd3d8'));
  }

  // Indicador de Markov (normal y con aviso), contador del log y botón de exportación (reposo, encima, descargando).
  hud() {
    const g = this.keep(this.add.graphics());
    const fase = this.time.now / 1000;
    this.keep(T(this, 40, 60, 'Indicador de Markov del HUD (arriba a la izquierda, junto al reloj)', 12, '#ffd34a'));
    dibujarIndicadorMarkov(g, 40, 90, 'Enfriando', false, fase);
    this.keep(T(this, 66, 92, 'Markov vagon4: Enfriando · riesgo(3) 10 %', 11));
    dibujarIndicadorMarkov(g, 40, 124, 'Cociendo', true, fase);
    this.keep(T(this, 66, 126, 'Markov vagon2: Cociendo▶ · riesgo(3) 27 % ⚠', 11, '#ffd34a'));
    this.keep(T(this, 40, 160, 'Sin aviso: borde normal · con aviso (≥ 25 %): borde amarillo parpadeante y texto amarillo', 10, '#9aa3ad'));
    this.keep(T(this, 40, 210, 'Contador del log (abajo a la derecha, junto a las alertas)', 12, '#ffd34a'));
    this.keep(T(this, 40, 236, 'Casos: 4 abiertos / 16 cerrados · Eventos: 142', 11, '#cfd3d8').setBackgroundColor('#000000aa').setPadding(6, 3));
    this.keep(T(this, 40, 290, 'Botón "Exportar Event Log" (150x26)', 12, '#ffd34a'));
    ['reposo', 'encima', 'descargando'].forEach((e, i) => {
      const x = 40 + i * 220, y = 320;
      dibujarBotonExportar(g, x, y, e);
      this.keep(T(this, x + 30, y + 13, e === 'descargando' ? 'Descargando…' : 'Exportar Event Log', 11, '#ffffff', [0, 0.5]));
      this.keep(T(this, x, y + 34, e, 10, '#9aa3ad'));
    });
    this.keep(T(this, 40, 390, `Aviso de riesgo: #${AVISO.toString(16)} · Exportar: reposo #3b7dd8, encima #5b9bf0, descargando #2e9e5b`, 10, '#9aa3ad'));
  }
}

new Phaser.Game({ type: Phaser.WEBGL, parent: 'game-container', width: 960, height: 540, backgroundColor: '#1c1a1e', scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH }, scene: [Hoja] });
