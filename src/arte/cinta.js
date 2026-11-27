// Cintas transportadoras que unen molienda → extrusora → cortadora → horno (solo dibujo).
// Una ruta es una lista de puntos (x, y) en coordenadas de la rejilla; sirve para dibujar la cinta
// y para ubicar la carga que viaja por ella.
import { aPantalla } from './geom.js';

export const RUTAS = {
  molienda: [[1.5, 1], [2.5, 1]], // arcilla molida hacia la extrusora
  extrusora: [[3.5, 1], [4.5, 1]], // barras de arcilla hacia la cortadora
  // El tercer valor es la altura en píxeles: la cinta de ladrillos va elevada para pasar por encima del horno
  // y baja por una rampa hasta el vagón que espera en Z1.
  cortadora: [[5.4, 1.45, 20], [5, 2.4, 34], [2, 2.4, 34], [2, 2.85, 14]], // ladrillos hacia el vagón que espera en Z1
};

const largo = (r) => r.slice(1).reduce((a, p, i) => a + Math.hypot(p[0] - r[i][0], p[1] - r[i][1]), 0);

// Punto de la ruta a la fracción f (0 a 1) de su largo, en coordenadas de rejilla.
export function puntoEnRuta(r, f) {
  let d = f * largo(r);
  for (let i = 1; i < r.length; i++) {
    const s = Math.hypot(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1]);
    if (d <= s || i === r.length - 1) {
      const k = s ? Math.min(d / s, 1) : 0;
      const z0 = r[i - 1][2] || 0, z1 = r[i][2] || 0;
      return [r[i - 1][0] + (r[i][0] - r[i - 1][0]) * k, r[i - 1][1] + (r[i][1] - r[i - 1][1]) * k, z0 + (z1 - z0) * k];
    }
    d -= s;
  }
  return r[0];
}

// Dibuja la cinta de una ruta como una banda oscura con bordes metálicos.
export function dibujarCinta(scene, ruta, ox, oy) {
  const g = scene.add.graphics();
  const elevada = ruta.some((q) => (q[2] || 0) > 0);
  const pt = (x, y, z = 0) => { const p = aPantalla(x, y); return { x: p.x + ox, y: p.y + oy - z }; };
  for (let i = 1; i < ruta.length; i++) {
    const [x0, y0, z0 = 0] = ruta[i - 1], [x1, y1, z1 = 0] = ruta[i];
    const dx = x1 - x0, dy = y1 - y0, n = Math.hypot(dx, dy);
    const w = 0.2, px = (-dy / n) * w, py = (dx / n) * w; // perpendicular en la rejilla
    const q = [pt(x0 + px, y0 + py, z0), pt(x1 + px, y1 + py, z1), pt(x1 - px, y1 - py, z1), pt(x0 - px, y0 - py, z0)];
    g.fillStyle(0x2a2e35, 1); g.fillPoints(q, true);
    g.lineStyle(2, 0xaeb6c0, 1); g.lineBetween(q[0].x, q[0].y, q[1].x, q[1].y); g.lineBetween(q[2].x, q[2].y, q[3].x, q[3].y);
  }
  if (elevada) { // patas de la cinta elevada
    g.lineStyle(2, 0x7d858f, 1);
    for (const [x, y, z = 0] of ruta) if (z > 30 && x > 4) { const a = pt(x, y, z), b = pt(x, y, 0); g.lineBetween(a.x, a.y, b.x, b.y); }
  }
  g.setDepth(elevada ? 8.6 : -800);
  return g;
}
