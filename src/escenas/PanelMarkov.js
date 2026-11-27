// Panel analítico de la cadena de Markov (tecla M o botón "Markov" del HUD del vagón). Escena superpuesta de 640x400
// que NO pausa la simulación. Pestañas: Matriz, Transitorio, Chapman-Kolmogorov, Largo plazo y Datos de la partida.
// Solo lee la simulación (núcleo src/sed/markov.js) y le envía solicitudes (compra de un vagón de reserva).
import { ANCHO, ALTO, UMBRAL_RIESGO } from '../config.js';
import { PALETA, hex } from '../arte/paleta.js';
import { COLOR_MARKOV, COLOR_PANEL, ABREV_MARKOV, dibujarMapaCalor, dibujarBarras, dibujarInsigniaMarkov, colorCalor } from '../arte/markovArte.js';
import { multiplicar } from '../sed/markov.js';

const W = 640, H = 400;
const X0 = (ANCHO - W) / 2, Y0 = (ALTO - H) / 2 + 14;
const F = (px, color = COLOR_PANEL.texto, extra = {}) => ({ fontFamily: 'monospace', fontSize: `${px}px`, color, ...extra });
const DESLIZ = { sx: X0 + 30, sy: Y0 + 336, sw: 300 };
const PESTANAS = [['matriz', 'Matriz'], ['transitorio', 'Transitorio'], ['ck', 'Chapman-K'], ['largo', 'Largo plazo'], ['datos', 'Datos partida']];

export class PanelMarkov extends Phaser.Scene {
  constructor() { super('PanelMarkov'); }

  init(datos) { this.idVagon = (datos && datos.id) || null; this.pestana = (datos && datos.pestana) || 'transitorio'; }

  create() {
    this.sim = this.registry.get('sim');
    this.gestor = this.registry.get('gestor');
    this.cadena = this.sim.cadenaRef;
    this.n = 5; this.m = 2; this.nCK = 3; this.lotes = 20;
    this.desde = 'actual'; // 'actual' (estado del vagón) o 'pi0' (Precalentando)
    this.barras = null; // valores mostrados (se animan hacia los nuevos)
    this.objs = [];
    if (!this.idVagon) { const r = this.sim.vagonMasRiesgoso(); this.idVagon = r ? r.id : this.sim.vagones[0].id; }
    this.sim.marcarAviso(this.idVagon);

    this.add.rectangle(X0 + W / 2, Y0 + H / 2, W, H, COLOR_PANEL.fondo, 0.97).setStrokeStyle(2, COLOR_PANEL.borde);
    this.add.text(X0 + 12, Y0 + 8, 'Cadena de Markov · estado térmico del vagón', F(13));
    this.subt = this.add.text(X0 + 12, Y0 + 26, '', F(10, COLOR_PANEL.tenue));
    // pestañas
    this.tabs = PESTANAS.map(([clave, texto], i) => {
      const x = X0 + 12 + i * 102, y = Y0 + 52;
      const r = this.add.rectangle(x, y, 98, 22, PALETA.metal, 0.6).setOrigin(0, 0.5).setInteractive({ useHandCursor: true });
      this.add.text(x + 49, y, texto, F(10, '#ffffff')).setOrigin(0.5);
      r.on('pointerdown', () => { this.pestana = clave; this.barras = null; this.dibujar(); });
      return { r, clave };
    });
    // selector de vagón
    this.btnVag = this.add.text(X0 + W - 12, Y0 + 52, '', F(10, '#ffffff', { backgroundColor: '#3b7dd8', padding: { x: 6, y: 4 } })).setOrigin(1, 0.5).setInteractive({ useHandCursor: true });
    this.btnVag.on('pointerdown', () => this.siguienteVagon());
    const cerrar = this.add.text(X0 + W - 12, Y0 + 12, '✕ Cerrar (M/Esc)', F(10, '#ffffff', { backgroundColor: '#a33a3a', padding: { x: 6, y: 3 } })).setOrigin(1, 0).setInteractive({ useHandCursor: true });
    cerrar.on('pointerdown', () => this.scene.stop());
    this.g = this.add.graphics();
    this.crearDeslizador();
    this.dibujar();
    // datos en vivo: cada 0,5 s (rendimiento: P^n solo se recalcula al cambiar n o el estado)
    this.time.addEvent({ delay: 500, loop: true, callback: () => { if (this.pestana !== 'ck') this.dibujar(); } });
    this.alPaso = () => { if (this.pestana === 'transitorio') this.dibujar(); };
    this.sim.on('pasoMarkov', this.alPaso);
    this.events.once('shutdown', () => this.sim.off('pasoMarkov', this.alPaso));
  }

  // Deslizador de n: una zona sobre la pista que atiende el clic y el arrastre (también con el dedo).
  crearDeslizador() {
    const { sx, sy, sw } = DESLIZ;
    this.zonaN = this.add.zone(sx + sw / 2, sy, sw + 20, 30).setInteractive({ useHandCursor: true });
    this.knob = this.add.circle(sx, sy, 9, 0xffd34a).setDepth(10);
    const fijar = (p) => {
      const n = Math.round(Phaser.Math.Clamp((p.x - sx) / sw, 0, 1) * 10);
      if (n !== this.n) { this.n = n; this.dibujar(); }
    };
    this.zonaN.on('pointerdown', fijar);
    this.zonaN.on('pointermove', (p) => { if (p.isDown) fijar(p); });
  }

  siguienteVagon() {
    const vs = this.sim.vagones;
    const i = vs.findIndex((v) => v.id === this.idVagon);
    this.idVagon = vs[(i + 1) % vs.length].id;
    this.sim.marcarAviso(this.idVagon);
    this.barras = null;
    this.dibujar();
  }

  limpiar() { this.objs.forEach((o) => o.destroy()); this.objs = []; this.g.clear(); }
  t(x, y, s, est) { const o = this.add.text(x, y, s, est); this.objs.push(o); return o; }
  boton(x, y, s, fn, color = '#4a5260') {
    const o = this.add.text(x, y, s, F(10, '#ffffff', { backgroundColor: color, padding: { x: 5, y: 3 } })).setInteractive({ useHandCursor: true });
    o.on('pointerdown', fn); this.objs.push(o); return o;
  }

  get vagon() { return this.sim.entidad(this.idVagon); }
  get M() { return this.cadena.matriz(this.sim.k, this.sim.varianteMarkov); }

  dibujar() {
    this.limpiar();
    this.tabs.forEach(({ r, clave }) => r.setFillStyle(this.pestana === clave ? PALETA.mantenimiento : PALETA.metal, this.pestana === clave ? 1 : 0.6));
    const v = this.vagon, c = v && v.cadena;
    const est = c ? `${c.estado}${c.estadoPendiente ? ` (listo → ${c.estadoPendiente})` : ''}` : 'sin carga en el horno';
    this.btnVag.setText(`▶ ${this.idVagon}`);
    this.subt.setText(`${this.idVagon} · ${est} · k = ${this.sim.k} · paso = 30 s de horno${this.sim.enfriamientoControlado ? ' · ENFRIAMIENTO CONTROLADO' : ''}`);
    if (c) dibujarInsigniaMarkov(this.g, X0 + W - 96, Y0 + 52, c.estado, { r: 9 });
    const conN = this.pestana === 'transitorio';
    this.knob.setVisible(conN); if (conN) this.zonaN.setInteractive(); else this.zonaN.disableInteractive();
    ({ matriz: () => this.vistaMatriz(), transitorio: () => this.vistaTransitorio(), ck: () => this.vistaCK(), largo: () => this.vistaLargo(), datos: () => this.vistaDatos() })[this.pestana]();
  }

  // ---- Pestaña Matriz: mapa de calor de P con la fila del estado actual resaltada ----
  vistaMatriz() {
    const c = this.vagon && this.vagon.cadena;
    const fila = c && !c.absorbida ? c.i : -1;
    this.objs.push(...dibujarMapaCalor(this, this.g, X0 + 16, Y0 + 92, this.M, this.cadena.estados, { celda: 62, alto: 34, resaltarFila: fila, fuente: 12 }));
    const notas = [
      'P = [p_ij] = P(X_{k+1} = j | X_k = i)',
      'Cada fila suma 1 (estocástica).',
      'Absorbentes: Conforme, Fisurado,',
      'Sobrecocido (p_ii = 1).',
      '',
      'Fila resaltada: estado actual',
      'del vagón; decide su paso k+1.',
      '',
      this.sim.enfriamientoControlado ? 'Enfriamiento controlado (F):\nfila Enfriando =\n(0, 0, .40, .58, .02, 0)' : 'F: enfriamiento controlado\n(cambia la fila Enfriando)',
    ];
    this.t(X0 + 470, Y0 + 92, notas.join('\n'), F(10, COLOR_PANEL.tenue, { lineSpacing: 3 }));
  }

  // ---- Pestaña Transitorio: π^(n) = π^(0) · P^n con deslizador de n y riesgo en 1, 3 y 5 pasos ----
  vistaTransitorio() {
    const c = this.vagon && this.vagon.cadena;
    const usaActual = this.desde === 'actual' && c;
    const origen = usaActual ? c.i : 0;
    const M = this.M;
    const pin = this.cadena.distribucion(this.n, origen, M);
    const objetivo = pin;
    if (!this.barras) this.barras = { de: objetivo, a: objetivo, t0: this.time.now };
    else if (this.barras.a.some((x, i) => Math.abs(x - objetivo[i]) > 1e-12)) this.barras = { de: this.mostradas(), a: objetivo, t0: this.time.now };
    const vals = this.mostradas();
    this.objs.push(...dibujarBarras(this, this.g, X0 + 46, Y0 + 92, 330, 170,
      this.cadena.estados.map((e, j) => ({ etiqueta: ABREV_MARKOV[e], valor: vals[j], color: COLOR_MARKOV[e] }))));
    this.t(X0 + 16, Y0 + 290, `π(${this.n}) = π(0)·P^${this.n}, π(0) = e_${this.cadena.estados[origen]}${usaActual ? ' (estado actual)' : ''}`, F(10));
    this.t(X0 + 16, Y0 + 305, `= [${pin.map((x) => x.toFixed(4)).join(', ')}]`, F(10, '#ffd34a'));
    // deslizador de n (0..10): arrastre con mouse o dedo (zona y perilla persistentes, ver crearDeslizador)
    const { sx, sy, sw } = DESLIZ;
    this.g.lineStyle(4, 0x6b7480, 1); this.g.lineBetween(sx, sy, sx + sw, sy);
    for (let i = 0; i <= 10; i++) this.t(sx + (i * sw) / 10, sy + 9, String(i), F(9, COLOR_PANEL.tenue)).setOrigin(0.5, 0);
    this.t(sx - 18, sy - 6, 'n', F(11, '#ffd34a'));
    this.knob.setPosition(sx + (this.n * sw) / 10, sy);
    this.boton(X0 + 340, Y0 + 328, '−', () => { this.n = Math.max(0, this.n - 1); this.dibujar(); });
    this.boton(X0 + 362, Y0 + 328, '+', () => { this.n = Math.min(10, this.n + 1); this.dibujar(); });
    this.boton(X0 + 16, Y0 + 362, this.desde === 'actual' ? 'Desde: estado actual' : 'Desde: π(0) = Precalentando', () => { this.desde = this.desde === 'actual' ? 'pi0' : 'actual'; this.barras = null; this.dibujar(); });
    // riesgo de daño (Fisurado ∪ Sobrecocido) en k = 1, 3 y 5 pasos
    const ret = c && (c.pendiente !== null || this.sim._zonaSiguienteOcupada(this.vagon));
    const Mr = ret ? this.cadena.matrizRetenida(M) : M;
    this.t(X0 + 400, Y0 + 92, `Riesgo de daño desde\n${this.cadena.estados[origen]}${ret ? '\n(vagón detenido: matriz retenida)' : ''}`, F(11, COLOR_PANEL.texto, { lineSpacing: 2 }));
    [1, 3, 5].forEach((k, i) => {
      const r = this.cadena.riesgo(k, origen, usaActual ? Mr : M);
      const alto = k === 3 && r >= UMBRAL_RIESGO;
      this.t(X0 + 400, Y0 + 150 + i * 46, `k = ${k}`, F(11, COLOR_PANEL.tenue));
      this.t(X0 + 460, Y0 + 140 + i * 46, `${(r * 100).toFixed(1)} %`, F(26, alto ? '#ffd34a' : r > 0.15 ? '#ff9a9a' : '#7fd6a0'));
    });
    this.t(X0 + 400, Y0 + 290, `Umbral del GDD: ${(UMBRAL_RIESGO * 100).toFixed(0)} % en 3 pasos\n(el indicador del HUD parpadea)`, F(9, COLOR_PANEL.tenue));
  }

  // Valores de las barras con una animación de 300 ms hacia el objetivo (Phaser 4: se redibuja cada cuadro).
  mostradas() {
    const b = this.barras;
    const f = Math.min(1, (this.time.now - b.t0) / 300);
    const e = 1 - (1 - f) * (1 - f);
    return b.a.map((x, i) => b.de[i] + (x - b.de[i]) * e);
  }

  update() {
    if (this.pestana === 'transitorio' && this.barras && this.time.now - this.barras.t0 < 320) this.dibujar();
  }

  // ---- Pestaña Chapman-Kolmogorov: P^(m+n) y P^m · P^n lado a lado ----
  vistaCK() {
    const M = this.M;
    const izq = this.cadena.matrizPotencia(this.m + this.nCK, M);
    const der = multiplicar(this.cadena.matrizPotencia(this.m, M), this.cadena.matrizPotencia(this.nCK, M));
    const err = Math.max(...izq.flat().map((x, i) => Math.abs(x - der.flat()[i])));
    this.t(X0 + 16, Y0 + 76, `P^(${this.m}+${this.nCK}) = P^${this.m + this.nCK}`, F(11, '#ffd34a'));
    this.t(X0 + 330, Y0 + 76, `P^${this.m} · P^${this.nCK}`, F(11, '#ffd34a'));
    this.objs.push(...dibujarMapaCalor(this, this.g, X0 + 8, Y0 + 104, izq, this.cadena.estados, { celda: 40, alto: 26, decimales: 3, fuente: 9 }));
    this.objs.push(...dibujarMapaCalor(this, this.g, X0 + 322, Y0 + 104, der, this.cadena.estados, { celda: 40, alto: 26, decimales: 3, fuente: 9 }));
    this.t(X0 + W / 2, Y0 + 270, `máx |P^(m+n) − P^m·P^n| = ${err.toExponential(1)}  ${err < 1e-12 ? '✓ iguales' : '✗'}`, F(12, err < 1e-12 ? '#7fd6a0' : '#ff9a9a')).setOrigin(0.5, 0);
    this.t(X0 + 16, Y0 + 300, 'Chapman-Kolmogorov: p_ij^(m+n) = Σ_k p_ik^(m) · p_kj^(n)  (todas las rutas por un estado intermedio)', F(10, COLOR_PANEL.tenue));
    this.t(X0 + 16, Y0 + 330, 'm:', F(11));
    for (let i = 1; i <= 5; i++) this.boton(X0 + 30 + i * 26, Y0 + 326, String(i), () => { this.m = i; this.dibujar(); }, this.m === i ? '#3b7dd8' : '#4a5260');
    this.t(X0 + 210, Y0 + 330, 'n:', F(11));
    for (let i = 1; i <= 5; i++) this.boton(X0 + 224 + i * 26, Y0 + 326, String(i), () => { this.nCK = i; this.dibujar(); }, this.nCK === i ? '#3b7dd8' : '#4a5260');
  }

  // ---- Pestaña Largo plazo: clasificación, N, t, B y calculadora de dimensionamiento ----
  vistaLargo() {
    const M = this.M;
    const cl = this.cadena.clasificar(M);
    const a = this.cadena.absorcion(M);
    this.t(X0 + 16, Y0 + 72, 'Estado         Clase  Tipo         Periodo', F(10, '#ffd34a'));
    cl.estados.forEach((e, i) => this.t(X0 + 16, Y0 + 88 + i * 14,
      `${e.estado.padEnd(14)} ${String(e.clase).padStart(3)}    ${(e.absorbente ? 'absorbente' : e.recurrente ? 'recurrente' : 'transitorio').padEnd(12)} ${e.periodo ?? '-'}`, F(10, hex(COLOR_MARKOV[e.estado]))));
    this.t(X0 + 16, Y0 + 176, `Irreducible: ${cl.irreducible ? 'sí' : 'no'} · Ergódica: ${cl.ergodica ? 'sí' : 'no'} → no hay π único;\nse usa la absorción: N = (I − Q)⁻¹, t = N·1, B = N·R`, F(10, COLOR_PANEL.tenue));
    const filas = a.transitorios.map((e, i) => `${ABREV_MARKOV[e]}  N=[${a.N[i].map((x) => x.toFixed(3)).join(' ')}]  t=${a.t[i].toFixed(3)}`);
    this.t(X0 + 16, Y0 + 212, filas.join('\n'), F(10, COLOR_PANEL.texto, { lineSpacing: 2 }));
    this.t(X0 + 16, Y0 + 262, '      B:  Conforme  Fisurado  Sobrecocido', F(10, '#ffd34a'));
    a.B.forEach((f, i) => this.t(X0 + 16, Y0 + 276 + i * 13, `${ABREV_MARKOV[a.transitorios[i]].padEnd(8)}  ${f.map((x) => x.toFixed(4).padStart(8)).join('  ')}`, F(10)));
    // observado en la partida
    const r = this.sim.resumenFase2();
    const tot = r.totalClasificados || 1;
    this.t(X0 + 330, Y0 + 72, 'Partida: resultados vs B(Precalentando)', F(10, '#ffd34a'));
    this.objs.push(...dibujarBarras(this, this.g, X0 + 360, Y0 + 92, 250, 110, ['Conforme', 'Fisurado', 'Sobrecocido'].map((e, j) => ({ etiqueta: ABREV_MARKOV[e], valor: a.B[0][j], valor2: r.resultados[e] / tot, color: COLOR_MARKOV[e] })), { segunda: true }));
    this.t(X0 + 330, Y0 + 226, `color = B teórico · blanco = observado (${r.totalClasificados} cargas)\npasos en horno: ${r.pasosMedios.toFixed(2)} (sin espera ${r.pasosUtilesMedios.toFixed(2)}) · t = ${r.t.toFixed(2)}`, F(9, COLOR_PANEL.tenue));
    // calculadora de dimensionamiento
    const d = this.sim.dimensionar(this.lotes);
    this.g.lineStyle(1, COLOR_PANEL.borde, 1); this.g.strokeRect(X0 + 326, Y0 + 258, 302, 132);
    this.t(X0 + 334, Y0 + 262, 'Dimensionamiento (con B y t)', F(10, '#ffd34a'));
    this.boton(X0 + 334, Y0 + 280, '−5', () => { this.lotes = Math.max(5, this.lotes - 5); this.dibujar(); });
    this.t(X0 + 372, Y0 + 283, `${this.lotes} cargas por turno`, F(10));
    this.boton(X0 + 520, Y0 + 280, '+5', () => { this.lotes = Math.min(60, this.lotes + 5); this.dibujar(); });
    this.t(X0 + 334, Y0 + 304, `Esperado: ${d.conformes.toFixed(1)} conformes · ${d.fisurados.toFixed(1)} fisurados · ${d.sobrecocidos.toFixed(1)} sobrecocidos\n→ ${d.reparaciones.toFixed(1)} vagones a reparar por turno\n   (cada reparación deja el vagón fuera del circuito)\nRecomendado: ${d.reservasRecomendadas ? 'tener 1 vagón de reserva' : 'no hace falta reserva'} (patio k = 1)`, F(9, COLOR_PANEL.texto, { lineSpacing: 2 }));
    const res = this.sim.red.M[this.sim.red.indiceP('Vagon_nuevo')];
    this.boton(X0 + 334, Y0 + 366, res ? 'Reserva en el patio ✓ (Vagon_nuevo = 1)' : 'Comprar vagón de reserva (−40 pts)', () => { const x = this.sim.comprarVagonReserva(); if (!x.ok) this.subt.setText('✕ ' + x.razon); this.dibujar(); }, res ? '#2e9e5b' : '#a07a1a');
  }

  // ---- Pestaña Datos de la partida: P estimada, diferencia con P y chi-cuadrado ----
  vistaDatos() {
    const chi = this.sim.revisarChi();
    const est = this.cadena.matrizEstimada();
    const C = this.sim.conteoMarkov.base;
    this.t(X0 + 16, Y0 + 74, `P estimada p̂_ij = n_ij / n_i  (${this.cadena.totalTransiciones()} transiciones muestreadas)`, F(10, '#ffd34a'));
    this.objs.push(...dibujarMapaCalor(this, this.g, X0 + 8, Y0 + 100, est, this.cadena.estados, { celda: 44, alto: 30, conteos: C, fuente: 10 }));
    const M = this.cadena.matriz(0, null);
    let difMax = 0;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 6; j++) if (C[i].some((x) => x > 0)) difMax = Math.max(difMax, Math.abs(est[i][j] - M[i][j]));
    const x = X0 + 352;
    this.t(x, Y0 + 100, `máx |p̂ − p| (filas observadas): ${difMax.toFixed(3)}`, F(10));
    this.t(x, Y0 + 126, 'Prueba chi-cuadrado (α = 0,05)', F(11, '#ffd34a'));
    this.t(x, Y0 + 146, `χ² = ${chi.chi2.toFixed(3)}\ngl = ${chi.gl}\nvalor p = ${chi.valorP.toFixed(4)}\nn = ${chi.n} transiciones`, F(11, COLOR_PANEL.texto, { lineSpacing: 3 }));
    this.t(x, Y0 + 224, chi.conclusion, F(10, chi.rechaza ? '#ff9a9a' : '#7fd6a0', { wordWrap: { width: 270 } }));
    const ret = this.sim.vagones.reduce((s, v) => s + (v.cadena ? v.cadena.pasosRetenidos : 0), 0);
    this.t(x, Y0 + 280, `Cada muestra de la fila i cuenta en n_ij,\naunque el vagón esté detenido esperando\nun token (retención). Muestras con el\nenfriamiento controlado van aparte.\nPasos retenidos (vagones actuales): ${ret}`, F(9, COLOR_PANEL.tenue, { lineSpacing: 2 }));
    if (this.sim.conteoMarkov.enfriamiento_controlado) {
      const ct = this.cadena.chiCuadrado('enfriamiento_controlado');
      this.t(x, Y0 + 360, `Fila controlada: χ²=${ct.chi2.toFixed(2)}, gl=${ct.gl}, p=${ct.valorP.toFixed(3)}`, F(9, ct.rechaza ? '#ff9a9a' : '#7fd6a0'));
    }
    this.g.fillStyle(colorCalor(1), 1);
  }
}
