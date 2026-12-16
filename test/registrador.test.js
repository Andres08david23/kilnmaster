// Pruebas del registrador de eventos (guía 5.7.5): orden normativo, tiempos crecientes, Case_ID únicos.
import test from 'node:test';
import assert from 'node:assert/strict';
import { generarLog } from '../src/juego/generadorLog.js';
import { ACTIVIDADES } from '../src/juego/Simulacion.js';
import { Registrador } from '../src/telemetria/registrador.js';
import { FECHA_BASE_LOG } from '../src/config.js';

const g = generarLog({ casos: 40 });
const filas = g.registrador.filas({ soloCerrados: true });
const porCaso = new Map();
for (const f of filas) { if (!porCaso.has(f.Case_ID)) porCaso.set(f.Case_ID, []); porCaso.get(f.Case_ID).push(f); }

test('cada caso tiene un Case_ID único y legible (VAG-0001)', () => {
  const ids = [...g.registrador.casos.keys()];
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) assert.match(id, /^VAG-\d{4}$/);
  assert.ok(porCaso.size >= 40);
});

test('un caso sin fallas recorre las actividades del modelo normativo en orden', () => {
  const limpio = [...porCaso.values()].find((fs) => !fs.some((f) => f.Activity === 'Reparar_vagon'));
  assert.ok(limpio, 'no hay casos sin fallas');
  assert.deepEqual(limpio.map((f) => f.Activity), ACTIVIDADES);
});

test('todo caso cerrado empieza en Cargar_vagon y termina en Descargar', () => {
  for (const [id, fs] of porCaso) {
    assert.equal(fs[0].Activity, 'Cargar_vagon', id);
    assert.equal(fs.at(-1).Activity, 'Descargar', id);
  }
});

test('los tiempos son crecientes y ningún evento termina antes de empezar', () => {
  for (const [id, fs] of porCaso) {
    for (let i = 0; i < fs.length; i++) {
      assert.ok(fs[i].Timestamp_Fin >= fs[i].Timestamp_Inicio, `${id} ${fs[i].Activity}`);
      if (i) assert.ok(fs[i].Timestamp_Inicio >= fs[i - 1].Timestamp_Inicio, `${id} orden`);
    }
  }
});

test('las marcas salen del reloj de simulación: FECHA_BASE_LOG + t × ESCALA (no la hora real)', () => {
  const r = new Registrador();
  assert.equal(r.marca(0), new Date(FECHA_BASE_LOG).toISOString());
  assert.equal(r.marca(5), '2026-01-01T06:00:30.000Z'); // 1 paso k = 5 s de juego = 30 s de horno
  assert.ok(filas.every((f) => f.Timestamp_Inicio.startsWith('2026-01-01') || f.Timestamp_Inicio.startsWith('2026-01-0')));
});

test('Clasificar_ladrillo registra el estado absorbente de la cadena', () => {
  for (const fs of porCaso.values()) {
    const c = fs.find((f) => f.Activity === 'Clasificar_ladrillo');
    assert.ok(['Conforme', 'Fisurado', 'Sobrecocido'].includes(c.Markov_State), c.Markov_State);
  }
});

test('un caso con fisura o sobrecocción tiene Reparar_vagon (desvío causado por la cadena)', () => {
  const malos = [...porCaso.values()].filter((fs) => fs.find((f) => f.Activity === 'Clasificar_ladrillo').Markov_State !== 'Conforme');
  assert.ok(malos.length > 0);
  for (const fs of malos) assert.ok(fs.some((f) => f.Activity === 'Reparar_vagon'));
});

test('la misma semilla produce el mismo log', () => {
  const a = generarLog({ casos: 15 }).registrador.filas({ soloCerrados: true });
  const b = generarLog({ casos: 15 }).registrador.filas({ soloCerrados: true });
  assert.deepEqual(a, b);
  const c = generarLog({ casos: 15, semillaMarkov: 7 }).registrador.filas({ soloCerrados: true });
  assert.notDeepEqual(a, c);
});

test('el escenario controlado identifica también las cargas dañadas antes de enfriar', () => {
  const { sim, registrador } = generarLog({ casos: 40, enfriamientoControlado: true });
  const cerrados = registrador.casosExportables(true);
  assert.ok(cerrados.some(c => !c.eventos.some(e => e.actividad === 'Enfriar')));
  for (const c of cerrados) {
    assert.equal(c.atributos.enfriamiento, 'controlado');
    assert.equal(c.atributos.vagones, 5);
    assert.equal(Number.isFinite(c.atributos.instanteDanoSim), c.atributos.resultado !== 'Conforme');
  }
  assert.equal(Object.values(registrador.resultadosCerrados()).reduce((a, b) => a + b), 40);
  assert.ok(Math.abs(sim.resumenFase2().t - 3.888888889) < 1e-6);
});
