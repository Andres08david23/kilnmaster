// Cadena de Markov en tiempo discreto (CMTD) homogénea. Núcleo formal: sin Phaser ni DOM.
// Notación (docs/modelo/markov.md): P = [p_ij] estocástica por filas; π^(n) = π^(0) · P^n (vector fila);
// absorción con P = [[Q, R], [0, I]], N = (I − Q)^−1, t = N·1, B = N·R; estimador p̂_ij = n_ij / n_i.
// Todo el azar sale del generador con semilla que se pasa como rng (función que devuelve un número en [0, 1)).

const TOL = 1e-9;

// ---- Álgebra lineal mínima (matrices como arreglos de filas) ----
export function identidad(n) {
  return Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
}

export function multiplicar(A, B) {
  const n = A.length, m = B[0].length, k = B.length;
  const C = Array.from({ length: n }, () => new Array(m).fill(0));
  for (let i = 0; i < n; i++) for (let p = 0; p < k; p++) {
    const a = A[i][p];
    if (a === 0) continue;
    for (let j = 0; j < m; j++) C[i][j] += a * B[p][j];
  }
  return C;
}

// Vector fila por matriz: v · M
export function vectorPorMatriz(v, M) {
  return M[0].map((_, j) => v.reduce((s, vi, i) => s + vi * M[i][j], 0));
}

// Potencia por cuadrados sucesivos: P^n (P^0 = I).
export function potencia(P, n) {
  let R = identidad(P.length), B = P.map((f) => [...f]);
  while (n > 0) {
    if (n & 1) R = multiplicar(R, B);
    B = multiplicar(B, B);
    n >>= 1;
  }
  return R;
}

// Inversa por eliminación de Gauss-Jordan con pivoteo parcial.
export function inversa(M) {
  const n = M.length;
  const A = M.map((f, i) => [...f, ...identidad(n)[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
    if (Math.abs(A[piv][c]) < 1e-14) throw new Error('matriz singular');
    [A[c], A[piv]] = [A[piv], A[c]];
    const d = A[c][c];
    for (let j = 0; j < 2 * n; j++) A[c][j] /= d;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = A[r][c];
      if (f !== 0) for (let j = 0; j < 2 * n; j++) A[r][j] -= f * A[c][j];
    }
  }
  return A.map((f) => f.slice(n));
}

// Resuelve A x = b por eliminación gaussiana (A cuadrada).
export function resolver(A, b) {
  const n = A.length;
  const M = A.map((f, i) => [...f, b[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    if (Math.abs(M[piv][c]) < 1e-14) throw new Error('sistema singular');
    [M[c], M[piv]] = [M[piv], M[c]];
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c];
      for (let j = c; j <= n; j++) M[r][j] -= f * M[c][j];
    }
  }
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let s = M[i][n];
    for (let j = i + 1; j < n; j++) s -= M[i][j] * x[j];
    x[i] = s / M[i][i];
  }
  return x;
}

const mcd = (a, b) => (b === 0 ? a : mcd(b, a % b));

// ---- Distribución chi-cuadrado: valor p = 1 − F(x; gl) con la gamma incompleta regularizada ----
function lnGamma(z) {
  const g = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let x = z, y = z, tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (const c of g) ser += c / ++y;
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

function gammaInferiorReg(a, x) {
  if (x <= 0) return 0;
  if (x < a + 1) { // serie
    let sum = 1 / a, del = sum, ap = a;
    for (let n = 0; n < 500; n++) { ap++; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-15) break; }
    return sum * Math.exp(-x + a * Math.log(x) - lnGamma(a));
  }
  // fracción continua de Lentz para Q(a, x)
  let b = x + 1 - a, c = 1 / 1e-300, d = 1 / b, h = d;
  for (let i = 1; i < 500; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;
    c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-15) break;
  }
  return 1 - Math.exp(-x + a * Math.log(x) - lnGamma(a)) * h;
}

export function valorPChi2(x, gl) {
  if (gl <= 0) return 1;
  return Math.max(0, Math.min(1, 1 - gammaInferiorReg(gl / 2, x / 2)));
}

// ---- Cadena de Markov ----
export class CadenaMarkov {
  // json: { nombre, estados, pi0, P, absorbentes, peligrosos, pasoMs, eventosFase1, variantes, franjas }
  // rng: () => [0, 1). opciones.conteo: matriz n×n compartida para acumular transiciones de varias instancias.
  constructor(json, rng, opciones = {}) {
    this.modelo = json;
    this.nombre = json.nombre;
    this.estados = json.estados;
    this.n = json.estados.length;
    this.P = json.P.map((f) => [...f]);
    this.pi0 = json.pi0 ? [...json.pi0] : this.estados.map((_, i) => (i === 0 ? 1 : 0));
    this.absorbentes = json.absorbentes || [];
    this.peligrosos = json.peligrosos || [];
    this.variantes = json.variantes || {};
    this.franjas = json.franjas || null;
    this.rng = rng || (() => { throw new Error('CadenaMarkov necesita un generador con semilla'); });
    CadenaMarkov.validar(this.P, this.estados);
    for (const [nom, v] of Object.entries(this.variantes)) {
      for (const [est, fila] of Object.entries(v)) CadenaMarkov.validar([fila], [`${nom}:${est}`]);
    }
    this.variante = null; // nombre de la variante activa (decisión del jugador) o null
    // conteo[v][i][j]: transiciones muestreadas, separadas por variante ('base' o el nombre de la variante)
    this.conteo = opciones.conteo || CadenaMarkov.conteoVacio(this.n);
    this.reiniciar();
  }

  static conteoVacio(n) { return { base: Array.from({ length: n }, () => new Array(n).fill(0)) }; }

  // Lanza un error si alguna fila tiene valores negativos o no suma 1 (tolerancia 1e-9).
  static validar(P, nombres = []) {
    P.forEach((fila, i) => {
      if (fila.some((p) => p < 0)) throw new Error(`fila ${nombres[i] ?? i} con probabilidad negativa`);
      const s = fila.reduce((a, b) => a + b, 0);
      if (Math.abs(s - 1) > TOL) throw new Error(`fila ${nombres[i] ?? i} suma ${s}, no 1`);
    });
    return true;
  }

  reiniciar(estado = null) {
    if (estado === null) {
      // estado inicial muestreado de π^(0) (si π^(0) es degenerada no consume números aleatorios)
      const i0 = this.pi0.findIndex((p) => p === 1);
      this.i = i0 >= 0 ? i0 : this._muestrear(this.pi0);
    } else {
      this.i = typeof estado === 'number' ? estado : this.indice(estado);
    }
    this.k = 0;
    this.pendiente = null; // avance muestreado que espera a que la entidad pueda moverse (ver paso)
    this.historial = []; // { k, de, muestra, a, retenido }
    this.pasosRetenidos = 0;
  }

  indice(e) {
    const i = this.estados.indexOf(e);
    if (i < 0) throw new Error(`estado desconocido: ${e}`);
    return i;
  }

  get estado() { return this.estados[this.i]; }
  get estadoPendiente() { return this.pendiente === null ? null : this.estados[this.pendiente]; }
  esAbsorbente(i = this.i) { return this.absorbentes.includes(typeof i === 'number' ? i : this.indice(i)); }
  esPeligroso(i = this.i) { return this.peligrosos.includes(typeof i === 'number' ? i : this.indice(i)); }
  get absorbida() { return this.esAbsorbente(this.i); }

  // Matriz vigente: P de la franja según k (si hay franjas) con las filas de la variante activa.
  matriz(k = this.k, variante = this.variante) {
    let base = this.P;
    if (this.franjas) {
      for (const f of this.franjas) if (k >= f.desde) base = f.P;
    }
    if (!variante || !this.variantes[variante]) return base;
    const M = base.map((f) => [...f]);
    for (const [est, fila] of Object.entries(this.variantes[variante])) M[this.indice(est)] = [...fila];
    return M;
  }

  // Método de la transformada inversa: primer j con acumulada ≥ u.
  _muestrear(fila) {
    const u = this.rng();
    let acc = 0;
    for (let j = 0; j < fila.length; j++) {
      acc += fila[j];
      if (u < acc) return j;
    }
    for (let j = fila.length - 1; j >= 0; j--) if (fila[j] > 0) return j; // redondeo de la acumulada
    return fila.length - 1;
  }

  // Un paso k → k+1: muestrea j con la fila del estado actual (u = rng()).
  // retener = true cuando la entidad no puede cambiar de fase todavía (la zona siguiente no ha liberado su token):
  //   - una muestra hacia un estado peligroso se aplica siempre (la carga se daña aunque esté detenida);
  //   - una muestra de avance (otro estado no peligroso) queda pendiente y se aplica con realizar();
  //   - mientras hay un avance pendiente, cada paso vuelve a muestrear la fila del estado actual y solo
  //     cuenta si cae en un estado peligroso (el vagón detenido sigue expuesto al calor).
  // Cada muestra se cuenta en conteo (n_ij) aunque quede retenida: es una realización de la fila i de P.
  paso(retener = false) {
    if (this.absorbida) return { k: this.k, de: this.estado, a: this.estado, muestra: this.estado, cambio: false, absorbida: true };
    const M = this.matriz();
    const de = this.i;
    const j = this._muestrear(M[de]);
    const clave = this.variante && this.variantes[this.variante] && this.variantes[this.variante][this.estados[de]] ? this.variante : 'base';
    if (!this.conteo[clave]) this.conteo[clave] = Array.from({ length: this.n }, () => new Array(this.n).fill(0));
    this.conteo[clave][de][j]++;
    this.k++;
    let a = de, retenido = false, listo = false;
    if (this.esPeligroso(j)) {
      a = j; this.pendiente = null;
    } else if (this.pendiente !== null) {
      retenido = true; // ya estaba listo para avanzar y sigue esperando
    } else if (j !== de) {
      if (retener) { this.pendiente = j; retenido = true; listo = true; } else a = j;
    }
    if (retenido) this.pasosRetenidos++;
    this.i = a;
    const reg = { k: this.k, de: this.estados[de], muestra: this.estados[j], a: this.estados[a], retenido, listo, cambio: a !== de };
    this.historial.push(reg);
    return { ...reg, absorbida: this.absorbida, peligro: this.esPeligroso(a) };
  }

  // Aplica el avance pendiente (la entidad ya se movió a la zona de su nueva fase).
  realizar() {
    if (this.pendiente === null) return null;
    const de = this.estado;
    this.i = this.pendiente;
    this.pendiente = null;
    return { de, a: this.estado };
  }

  // P^n
  matrizPotencia(n, M = this.matriz()) { return potencia(M, n); }

  // π^(n) = π^(0) · P^n. pi0 puede ser un vector o el nombre de un estado (vector degenerado).
  distribucion(n, pi0 = this.pi0, M = this.matriz()) {
    const v = typeof pi0 === 'string' || typeof pi0 === 'number' ? this.estados.map((_, i) => (i === (typeof pi0 === 'number' ? pi0 : this.indice(pi0)) ? 1 : 0)) : pi0;
    return vectorPorMatriz(v, potencia(M, n));
  }

  // Probabilidad de estar en un estado peligroso dentro de k pasos, desde el estado dado.
  riesgo(k, desde = this.i, M = this.matriz()) {
    const d = this.distribucion(k, typeof desde === 'number' ? desde : this.indice(desde), M);
    return this.peligrosos.reduce((s, j) => s + d[j], 0);
  }

  // Matriz efectiva de un paso cuando la entidad está retenida: la masa de avance se queda en el estado actual.
  matrizRetenida(M = this.matriz()) {
    return M.map((fila, i) => {
      if (this.esAbsorbente(i)) return [...fila];
      const r = fila.map((p, j) => (this.esPeligroso(j) ? p : 0));
      r[i] = 1 - r.reduce((a, b) => a + b, 0);
      return r;
    });
  }

  // Estado estacionario: π = π · P, Σπ = 1. Se resuelve (Pᵀ − I) πᵀ = 0 cambiando la última ecuación por Σπ = 1.
  // Solo tiene sentido como vector único en una cadena ergódica; en una absorbente devuelve una de las soluciones.
  estacionaria(M = this.matriz()) {
    const n = this.n;
    const A = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => M[j][i] - (i === j ? 1 : 0)));
    A[n - 1] = new Array(n).fill(1);
    const b = new Array(n).fill(0); b[n - 1] = 1;
    try {
      return resolver(A, b);
    } catch (e) {
      return null; // varias clases cerradas: no hay π único
    }
  }

  // Clasificación de estados: clases que se comunican (cierre transitivo), recurrente/transitorio/absorbente y periodo.
  clasificar(M = this.matriz()) {
    const n = this.n;
    const alc = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => i === j || M[i][j] > 0));
    for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (alc[i][k] && alc[k][j]) alc[i][j] = true;
    const clase = new Array(n).fill(-1);
    const clases = [];
    for (let i = 0; i < n; i++) {
      if (clase[i] >= 0) continue;
      const c = [];
      for (let j = 0; j < n; j++) if (alc[i][j] && alc[j][i]) { clase[j] = clases.length; c.push(j); }
      clases.push(c);
    }
    // una clase es cerrada (recurrente en cadena finita) si no sale de ella ninguna flecha
    const cerrada = clases.map((c) => c.every((i) => M[i].every((p, j) => p === 0 || c.includes(j))));
    // periodo: mcd de las longitudes n ≤ 2·|S| con p_ii^(n) > 0
    const periodo = new Array(n).fill(0);
    let Pn = identidad(n);
    for (let paso = 1; paso <= 2 * n + 2; paso++) {
      Pn = multiplicar(Pn, M);
      for (let i = 0; i < n; i++) if (Pn[i][i] > 1e-15) periodo[i] = mcd(periodo[i], paso);
    }
    const estados = this.estados.map((e, i) => ({
      estado: e,
      clase: clase[i] + 1,
      absorbente: Math.abs(M[i][i] - 1) < TOL,
      recurrente: cerrada[clase[i]],
      transitorio: !cerrada[clase[i]],
      periodo: periodo[i] || null,
    }));
    const irreducible = clases.length === 1;
    const aperiodica = estados.every((e) => e.periodo === 1);
    return { estados, clases: clases.map((c) => c.map((i) => this.estados[i])), irreducible, ergodica: irreducible && aperiodica };
  }

  // Absorción: N = (I − Q)^−1, t = N·1, B = N·R (filas = transitorios, columnas de B = absorbentes).
  absorcion(M = this.matriz()) {
    if (!this.absorbentes.length) return null;
    const T = this.estados.map((_, i) => i).filter((i) => !this.absorbentes.includes(i));
    const Q = T.map((i) => T.map((j) => M[i][j]));
    const R = T.map((i) => this.absorbentes.map((j) => M[i][j]));
    const IQ = Q.map((f, a) => f.map((q, b) => (a === b ? 1 : 0) - q));
    const N = inversa(IQ);
    const t = N.map((f) => f.reduce((s, x) => s + x, 0));
    const B = multiplicar(N, R);
    return { transitorios: T.map((i) => this.estados[i]), absorbentes: this.absorbentes.map((i) => this.estados[i]), Q, R, N, t, B };
  }

  // P estimada p̂_ij = n_ij / n_i (máxima verosimilitud) con las transiciones acumuladas.
  matrizEstimada(variante = 'base') {
    const C = this.conteo[variante] || CadenaMarkov.conteoVacio(this.n).base;
    return C.map((fila, i) => {
      const ni = fila.reduce((a, b) => a + b, 0);
      if (ni === 0) return this.esAbsorbente(i) ? fila.map((_, j) => (i === j ? 1 : 0)) : fila.map(() => 0);
      return fila.map((x) => x / ni);
    });
  }

  totalTransiciones(variante = 'base') {
    const C = this.conteo[variante];
    return C ? C.flat().reduce((a, b) => a + b, 0) : 0;
  }

  // Prueba chi-cuadrado de bondad de ajuste por filas: Σ (n_ij − n_i·p_ij)² / (n_i·p_ij) sobre las celdas con p_ij > 0
  // de las filas observadas; gl = Σ (celdas con p_ij > 0 − 1). Conclusión con α = 0,05.
  chiCuadrado(variante = 'base', alfa = 0.05) {
    const C = this.conteo[variante];
    const M = variante === 'base' ? this.matriz(this.k, null) : this.matriz(this.k, variante);
    let chi2 = 0, gl = 0, n = 0;
    const detalle = [];
    if (C) {
      C.forEach((fila, i) => {
        const ni = fila.reduce((a, b) => a + b, 0);
        if (ni === 0 || this.esAbsorbente(i)) return;
        const cols = M[i].map((p, j) => j).filter((j) => M[i][j] > 0);
        let parcial = 0;
        for (const j of cols) {
          const esp = ni * M[i][j];
          parcial += (fila[j] - esp) ** 2 / esp;
        }
        chi2 += parcial; gl += cols.length - 1; n += ni;
        detalle.push({ estado: this.estados[i], n: ni, chi2: parcial });
      });
    }
    const valorP = valorPChi2(chi2, gl);
    return {
      chi2, gl, valorP, n, alfa, detalle,
      rechaza: gl > 0 && valorP < alfa,
      conclusion: gl === 0 ? 'Sin transiciones suficientes para la prueba'
        : valorP < alfa ? `Se rechaza H0 (p = ${valorP.toFixed(3)} < ${alfa}): el juego no respeta P`
          : `No se rechaza H0 (p = ${valorP.toFixed(3)} ≥ ${alfa}): las transiciones observadas son compatibles con P`,
    };
  }
}
