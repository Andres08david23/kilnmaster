// Pruebas del núcleo estocástico contra analisis/resultados_python.json (sección 5.7.1 de la guía).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CadenaMarkov, multiplicar, potencia } from '../src/sed/markov.js';
import { Aleatorio } from '../src/sed/aleatorio.js';
import { SEMILLA_MARKOV } from '../src/config.js';
import { cargar } from './helpers.js';

const py = JSON.parse(readFileSync(new URL('../analisis/resultados_python.json', import.meta.url), 'utf8'));
const json = cargar('markov/estado_termico');
const nueva = (semilla = SEMILLA_MARKOV) => { const a = new Aleatorio(semilla); return new CadenaMarkov(json, () => a.siguiente()); };
const cerca = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b} (tol ${tol})`);
const matrizCerca = (A, B, tol, msg) => A.forEach((f, i) => f.forEach((x, j) => cerca(x, B[i][j], tol, `${msg}[${i}][${j}]`)));

test('el JSON de la cadena es el mismo de Python (estados, P y π0)', () => {
  assert.deepEqual(json.estados, py.estados);
  matrizCerca(json.P, py.P, 1e-12, 'P');
  assert.deepEqual(json.pi0, py.pi0);
  assert.deepEqual(json.variantes.enfriamiento_controlado.Enfriando, py.fila_enfriamiento_controlado);
});

test('P es estocástica y una fila que no suma 1 lanza error', () => {
  assert.ok(CadenaMarkov.validar(json.P));
  const malo = { ...json, P: json.P.map((f, i) => (i === 0 ? [0.3, 0.6, 0, 0, 0.08, 0] : f)) };
  assert.throws(() => new CadenaMarkov(malo, () => 0.5), /suma/);
});

test('Chapman-Kolmogorov: P^5 = P^2 · P^3 y P^(m+n) = P^m · P^n', () => {
  const c = nueva();
  matrizCerca(c.matrizPotencia(5), multiplicar(c.matrizPotencia(2), c.matrizPotencia(3)), 1e-12, 'P5');
  matrizCerca(potencia(json.P, 7), multiplicar(potencia(json.P, 3), potencia(json.P, 4)), 1e-12, 'P7');
  matrizCerca(c.matrizPotencia(5), py.P5, 1e-6, 'P5 vs Python');
});

test('distribución transitoria π^(n) = π^(0) · P^n igual a Python (n = 0..20)', () => {
  const c = nueva();
  for (const [n, v] of Object.entries(py.transitorio)) {
    c.distribucion(Number(n)).forEach((x, j) => cerca(x, v[j], 1e-6, `pi(${n})[${j}]`));
  }
  // valores de la ficha D.5
  const p2 = c.distribucion(2);
  [0.09, 0.341, 0.403, 0, 0.1288, 0.0372].forEach((x, j) => cerca(p2[j], x, 1e-9, `pi(2)[${j}]`));
});

test('riesgo de fallo en k pasos igual a Python', () => {
  const c = nueva();
  for (const [estado, fila] of Object.entries(py.riesgo)) {
    for (const [k, v] of Object.entries(fila)) cerca(c.riesgo(Number(k), estado), v, 1e-6, `riesgo ${estado} k=${k}`);
  }
});

test('absorción: N, t y B iguales a Python (y con enfriamiento controlado)', () => {
  const c = nueva();
  const a = c.absorcion();
  matrizCerca(a.N, py.N, 1e-6, 'N');
  a.t.forEach((x, i) => cerca(x, py.t[i], 1e-6, `t[${i}]`));
  matrizCerca(a.B, py.B, 1e-6, 'B');
  cerca(a.t[0], 3.57, 0.005, 't desde Precalentando (ficha)');
  const ctrl = c.absorcion(c.matriz(0, 'enfriamiento_controlado'));
  matrizCerca(ctrl.B, py.enfriamiento_controlado.B, 1e-6, 'B controlado');
  ctrl.t.forEach((x, i) => cerca(x, py.enfriamiento_controlado.t[i], 1e-6, `t controlado[${i}]`));
});

test('clasificación: 3 transitorios en clases propias, 3 absorbentes, periodo 1, no ergódica', () => {
  const c = nueva();
  const r = c.clasificar();
  assert.equal(r.clases.length, 6);
  assert.equal(r.ergodica, false);
  assert.equal(r.irreducible, false);
  for (const e of r.estados) {
    const esperado = py.clasificacion[e.estado];
    assert.equal(e.transitorio, esperado.tipo === 'transitorio', e.estado);
    assert.equal(e.absorbente, esperado.tipo === 'absorbente', e.estado);
    assert.equal(e.periodo, 1, e.estado);
  }
});

test('estacionaria() resuelve π = π·P en una cadena ergódica (control con una P de 2 estados)', () => {
  const erg = { nombre: 'control', estados: ['A', 'B'], P: [[0.9, 0.1], [0.5, 0.5]], pi0: [1, 0] };
  const c = new CadenaMarkov(erg, () => 0.3);
  const pi = c.estacionaria();
  cerca(pi[0], 5 / 6, 1e-12, 'piA'); cerca(pi[1], 1 / 6, 1e-12, 'piB');
  assert.equal(c.clasificar().ergodica, true);
});

test('10 000 vagones simulados con la semilla de config.js: absorción a menos de 0,02 de B y pasos medios cerca de t', () => {
  const c = nueva();
  const finales = [0, 0, 0];
  let pasos = 0;
  const V = 10000;
  for (let v = 0; v < V; v++) {
    c.reiniciar();
    while (!c.absorbida) { c.paso(); pasos++; }
    finales[c.absorbentes.indexOf(c.i)]++;
  }
  finales.forEach((f, j) => cerca(f / V, py.B[0][j], 0.02, `absorción ${json.estados[3 + j]}`));
  cerca(pasos / V, py.t[0], 0.08, 'pasos medios');
  // la P estimada se acerca a P y chi-cuadrado no la rechaza con α = 0,05
  const est = c.matrizEstimada();
  for (let i = 0; i < 3; i++) est[i].forEach((x, j) => cerca(x, json.P[i][j], 0.02, `p̂[${i}][${j}]`));
  const chi = c.chiCuadrado();
  assert.equal(chi.gl, 7);
  assert.equal(chi.rechaza, false, chi.conclusion);
});

test('la misma semilla repite exactamente la misma secuencia de estados', () => {
  const sec = (s) => { const c = nueva(s); const r = []; for (let v = 0; v < 200; v++) { c.reiniciar(); while (!c.absorbida) r.push(c.paso().a); } return r.join(','); };
  assert.equal(sec(SEMILLA_MARKOV), sec(SEMILLA_MARKOV));
  assert.notEqual(sec(SEMILLA_MARKOV), sec(SEMILLA_MARKOV + 1));
});

test('chi-cuadrado sí rechaza una muestra que no viene de P', () => {
  const sesgada = { ...json, P: json.P.map((f, i) => (i === 0 ? [0.6, 0.32, 0, 0, 0.08, 0] : f)) };
  const a = new Aleatorio(5);
  const datos = new CadenaMarkov(sesgada, () => a.siguiente());
  for (let v = 0; v < 2000; v++) { datos.reiniciar(); while (!datos.absorbida) datos.paso(); }
  const contra = new CadenaMarkov(json, () => 0.5, { conteo: datos.conteo });
  assert.equal(contra.chiCuadrado().rechaza, true);
});

test('retener: un avance muestreado queda pendiente; una fisura se aplica aunque el vagón esté detenido', () => {
  // u = 0.5 en Precalentando cae en Cociendo (acumulada 0.30 < 0.5 ≤ 0.92) → pendiente
  const us = [0.5, 0.5, 0.95];
  const c = new CadenaMarkov(json, () => us.shift());
  let r = c.paso(true);
  assert.equal(c.estado, 'Precalentando');
  assert.equal(c.estadoPendiente, 'Cociendo');
  assert.equal(r.listo, true);
  r = c.paso(true); // sigue esperando: la muestra (Cociendo) no cambia nada
  assert.equal(r.retenido, true);
  assert.equal(c.pasosRetenidos, 2);
  r = c.paso(true); // u = 0.95 → Fisurado (acumulada 0.92 < 0.95): se aplica
  assert.equal(c.estado, 'Fisurado');
  assert.equal(c.estadoPendiente, null);
  assert.equal(r.peligro, true);
  assert.equal(c.conteo.base[0].reduce((a, b) => a + b, 0), 3, 'las tres muestras cuentan para p̂');
  const c2 = new CadenaMarkov(json, () => 0.5);
  c2.paso(true);
  assert.deepEqual(c2.realizar(), { de: 'Precalentando', a: 'Cociendo' });
});

test('matriz retenida: la masa de avance se queda en el estado y las filas siguen sumando 1', () => {
  const c = nueva();
  const R = c.matrizRetenida();
  CadenaMarkov.validar(R);
  assert.deepEqual(R[1], [0, 0.9, 0, 0, 0.04, 0.06].map((x, j) => (j === 1 ? R[1][1] : x)));
  cerca(R[1][1], 0.9, 1e-12, 'Cociendo retenido');
});

test('no queda ningún Math.random() en src/', async () => {
  const { readdirSync, statSync } = await import('node:fs');
  const { join } = await import('node:path');
  const raiz = new URL('../src/', import.meta.url).pathname;
  const malos = [];
  const recorrer = (d) => {
    for (const f of readdirSync(d)) {
      const p = join(d, f);
      if (statSync(p).isDirectory()) recorrer(p);
      else if (p.endsWith('.js') && /Math\.random\s*\(/.test(readFileSync(p, 'utf8'))) malos.push(p);
    }
  };
  recorrer(decodeURIComponent(raiz.replace(/^\/([A-Za-z]:)/, '$1')));
  assert.deepEqual(malos, []);
});
