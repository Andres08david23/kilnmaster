// Arte de la Fase 2 (docs/arte.md, sección "Fase 2"): estados de Markov sobre el vagón, mapa de calor de P,
// barras de π^(n), indicador del HUD, contador del log y botón de exportación. Todo dibujado en código.
import { PALETA, hex } from './paleta.js';

// Un color y un ícono por estado de la cadena, ordenados de menor a mayor riesgo
// (riesgo = probabilidad de Fisurado ∪ Sobrecocido en 3 pasos; los absorbentes al final).
export const COLOR_MARKOV = {
  Conforme: 0x2e9e5b, // verde: absorbente bueno
  Enfriando: 0x3b7dd8, // azul: riesgo 0,099
  Cociendo: 0xff7a1a, // naranja: riesgo 0,207
  Precalentando: 0xf2b84b, // ámbar: riesgo 0,240
  Sobrecocido: 0xa0522d, // siena quemado: absorbente malo
  Fisurado: 0xd64545, // rojo: absorbente malo
};
export const ORDEN_RIESGO = ['Conforme', 'Enfriando', 'Cociendo', 'Precalentando', 'Sobrecocido', 'Fisurado'];
export const ICONO_MARKOV = { Precalentando: 'llama1', Cociendo: 'llama2', Enfriando: 'copo', Conforme: 'check', Fisurado: 'grieta', Sobrecocido: 'carbon' };
export const ABREV_MARKOV = { Precalentando: 'PRE', Cociendo: 'COC', Enfriando: 'ENF', Conforme: 'OK', Fisurado: 'FIS', Sobrecocido: 'SOB' };
export const COLOR_PANEL = { fondo: 0x1f1c22, borde: 0x5a5560, texto: '#f1ece4', tenue: '#9aa3ad', resalte: 0xffd34a, peligro: 0xd64545, bien: 0x2e9e5b };
export const AVISO = 0xffd34a; // amarillo del indicador de riesgo

// Mezcla dos colores (f = 0 → a, f = 1 → b).
export function mezclar(a, b, f) {
  const m = (s) => Math.round(((a >> s) & 255) * (1 - f) + ((b >> s) & 255) * f);
  return (m(16) << 16) | (m(8) << 8) | m(0);
}

// Color del mapa de calor: blanco (0) → rojo (1).
export const colorCalor = (p) => mezclar(0xffffff, 0xc0392b, Math.max(0, Math.min(1, p)));

// Ícono pequeño de cada estado de Markov (blanco sobre la insignia).
export function iconoMarkov(g, estado, x, y, r = 5, color = 0xffffff) {
  g.fillStyle(color, 1); g.lineStyle(1.6, color, 1);
  switch (ICONO_MARKOV[estado]) {
    case 'llama1':
      g.fillTriangle(x - r * 0.6, y + r * 0.6, x + r * 0.6, y + r * 0.6, x, y - r * 0.8);
      break;
    case 'llama2':
      g.fillTriangle(x - r * 0.8, y + r * 0.7, x + r * 0.1, y + r * 0.7, x - r * 0.35, y - r * 0.9);
      g.fillTriangle(x - r * 0.1, y + r * 0.7, x + r * 0.8, y + r * 0.7, x + r * 0.35, y - r * 0.6);
      break;
    case 'copo':
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI) / 3;
        g.lineBetween(x - Math.cos(a) * r, y - Math.sin(a) * r, x + Math.cos(a) * r, y + Math.sin(a) * r);
      }
      break;
    case 'check':
      g.lineStyle(2, color, 1);
      g.beginPath(); g.moveTo(x - r * 0.7, y); g.lineTo(x - r * 0.15, y + r * 0.6); g.lineTo(x + r * 0.8, y - r * 0.6); g.strokePath();
      break;
    case 'grieta':
      g.lineStyle(2, color, 1);
      g.beginPath(); g.moveTo(x - r * 0.2, y - r); g.lineTo(x + r * 0.3, y - r * 0.2); g.lineTo(x - r * 0.3, y + r * 0.2); g.lineTo(x + r * 0.2, y + r); g.strokePath();
      break;
    case 'carbon':
      g.fillStyle(0x111111, 1); g.fillCircle(x, y, r * 0.75);
      g.lineStyle(1.2, color, 1); g.strokeCircle(x, y, r * 0.75);
      break;
    default:
      g.fillCircle(x, y, r * 0.5);
  }
}

// Insignia del estado de Markov sobre el vagón: círculo de color con ícono; anillo si el avance está pendiente;
// borde amarillo grueso si el riesgo en 3 pasos supera el umbral (parpadea con `fase`).
export function dibujarInsigniaMarkov(g, x, y, estado, { color = null, pendiente = false, riesgo = false, fase = 0, r = 9 } = {}) {
  const c = color ?? COLOR_MARKOV[estado] ?? 0x888888;
  g.fillStyle(0x000000, 0.35); g.fillCircle(x + 1, y + 2, r + 1);
  g.fillStyle(c, 1); g.fillCircle(x, y, r);
  g.lineStyle(1.5, 0x1c1a1e, 1); g.strokeCircle(x, y, r);
  iconoMarkov(g, estado, x, y, r * 0.6);
  if (pendiente) { g.lineStyle(2, 0xffffff, 0.6 + 0.4 * Math.sin(fase * 6)); g.strokeCircle(x, y, r + 4); }
  if (riesgo && Math.sin(fase * 8) > -0.2) { g.lineStyle(3, AVISO, 1); g.strokeCircle(x, y, r + 2); }
}

// Mapa de calor de una matriz (filas y columnas = estados) con los valores escritos.
// Devuelve los textos creados (para destruirlos al redibujar).
export function dibujarMapaCalor(scene, g, x, y, M, estados, { celda = 46, alto = 26, decimales = 2, resaltarFila = -1, etiquetas = true, conteos = null, fuente = 10 } = {}) {
  const textos = [];
  const t = (tx, ty, s, est = {}) => { const o = scene.add.text(tx, ty, s, { fontFamily: 'monospace', fontSize: `${fuente}px`, color: '#1c1a1e', ...est }).setOrigin(0.5); textos.push(o); return o; };
  const izq = etiquetas ? 62 : 0;
  if (etiquetas) {
    estados.forEach((e, j) => t(x + izq + j * celda + celda / 2, y - 9, ABREV_MARKOV[e] || e.slice(0, 3), { color: hex(COLOR_MARKOV[e] ?? PALETA.texto), fontStyle: 'bold' }));
    estados.forEach((e, i) => t(x + izq / 2, y + i * alto + alto / 2, e.length > 9 ? e.slice(0, 9) : e, { color: hex(COLOR_MARKOV[e] ?? PALETA.texto), fontSize: '9px' }));
  }
  M.forEach((fila, i) => fila.forEach((p, j) => {
    const cx = x + izq + j * celda, cy = y + i * alto;
    g.fillStyle(colorCalor(p), 1); g.fillRect(cx, cy, celda - 2, alto - 2);
    const s = p === 0 ? '·' : p.toFixed(decimales).replace(/^0\./, '.');
    t(cx + celda / 2 - 1, cy + alto / 2 - (conteos ? 4 : 1), s, { color: p > 0.55 ? '#ffffff' : '#1c1a1e' });
    if (conteos) t(cx + celda / 2 - 1, cy + alto / 2 + 7, `n=${conteos[i][j]}`, { fontSize: '8px', color: p > 0.55 ? '#ffe' : '#555' });
  }));
  if (resaltarFila >= 0) { g.lineStyle(2, COLOR_PANEL.resalte, 1); g.strokeRect(x + izq - 2, y + resaltarFila * alto - 2, M[0].length * celda + 2, alto + 2); }
  return textos;
}

// Botón "Exportar Event Log" en sus tres estados: reposo, encima (hover) y descargando.
export function dibujarBotonExportar(g, x, y, estado = 'reposo', w = 150, h = 26) {
  const color = { reposo: 0x3b7dd8, encima: 0x5b9bf0, descargando: 0x2e9e5b }[estado];
  g.fillStyle(0x000000, 0.4); g.fillRoundedRect(x + 2, y + 3, w, h, 5);
  g.fillStyle(color, 1); g.fillRoundedRect(x, y, w, h, 5);
  if (estado === 'encima') { g.lineStyle(2, 0xffffff, 0.9); g.strokeRoundedRect(x, y, w, h, 5); }
  // flecha de descarga
  const ax = x + 16, ay = y + h / 2;
  g.lineStyle(2, 0xffffff, 1); g.lineBetween(ax, ay - 7, ax, ay + 3);
  g.fillStyle(0xffffff, 1); g.fillTriangle(ax - 5, ay + 1, ax + 5, ay + 1, ax, ay + 7);
  g.lineBetween(ax - 7, ay + 9, ax + 7, ay + 9);
}

// Indicador de Markov del HUD (arriba a la izquierda): insignia + texto; borde amarillo si hay riesgo.
export function dibujarIndicadorMarkov(g, x, y, estado, aviso, fase = 0, w = 340, h = 22) {
  g.fillStyle(0x000000, 0.67); g.fillRoundedRect(x, y, w, h, 4);
  if (aviso && Math.sin(fase * 8) > -0.2) { g.lineStyle(2, AVISO, 1); g.strokeRoundedRect(x, y, w, h, 4); }
  if (estado) dibujarInsigniaMarkov(g, x + 12, y + h / 2, estado, { r: 8 });
}

// Barras verticales (π^(n), π contra frecuencias). valores: [{ etiqueta, valor, color, valor2 }]. Escala fija 0..1.
export function dibujarBarras(scene, g, x, y, w, h, valores, { maximo = 1, segunda = false } = {}) {
  const textos = [];
  g.lineStyle(1, 0x6b7480, 1); g.lineBetween(x, y + h, x + w, y + h); g.lineBetween(x, y, x, y + h);
  for (const v of [0, 0.25, 0.5, 0.75, 1]) {
    const yy = y + h - (v / maximo) * h;
    g.lineStyle(1, 0x3a3f47, 0.6); g.lineBetween(x, yy, x + w, yy);
    textos.push(scene.add.text(x - 4, yy, (v * maximo).toFixed(2), { fontFamily: 'monospace', fontSize: '8px', color: '#7d8794' }).setOrigin(1, 0.5));
  }
  const bw = w / valores.length;
  valores.forEach((v, i) => {
    const bx = x + i * bw + bw * 0.15, ancho = segunda ? bw * 0.35 : bw * 0.7;
    const bh = (Math.min(v.valor, maximo) / maximo) * h;
    g.fillStyle(v.color ?? 0xcccccc, 1); g.fillRect(bx, y + h - bh, ancho, bh);
    textos.push(scene.add.text(bx + ancho / 2, y + h - bh - 2, v.valor.toFixed(3), { fontFamily: 'monospace', fontSize: '8px', color: '#f1ece4' }).setOrigin(0.5, 1));
    if (segunda && v.valor2 !== undefined) {
      const bh2 = (Math.min(v.valor2, maximo) / maximo) * h;
      g.fillStyle(0xffffff, 0.85); g.fillRect(bx + ancho + 2, y + h - bh2, ancho, bh2);
      g.lineStyle(1, v.color ?? 0xcccccc, 1); g.strokeRect(bx + ancho + 2, y + h - bh2, ancho, bh2);
      textos.push(scene.add.text(bx + ancho * 1.5 + 2, y + h - bh2 - 2, v.valor2.toFixed(3), { fontFamily: 'monospace', fontSize: '8px', color: '#cfd3d8' }).setOrigin(0.5, 1));
    }
    textos.push(scene.add.text(bx + (segunda ? ancho : ancho / 2), y + h + 8, v.etiqueta, { fontFamily: 'monospace', fontSize: '9px', color: hex(v.color ?? 0xcccccc) }).setOrigin(0.5, 0));
  });
  return textos;
}
