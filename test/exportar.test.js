// Pruebas de la exportación del Event Log (guía 5.7.6).
import test from 'node:test';
import assert from 'node:assert/strict';
import { generarLog } from '../src/juego/generadorLog.js';
import { exportarCSV } from '../src/telemetria/exportarCSV.js';
import { exportarXES } from '../src/telemetria/exportarXES.js';
import { COLUMNAS } from '../src/telemetria/registrador.js';

const g = generarLog({ casos: 5 });

test('el XES de 5 casos es XML bien formado y tiene 5 trazas', () => {
  const xes = exportarXES(g.registrador, { soloCerrados: true });
  assert.ok(xes.startsWith('<?xml'));
  assert.equal((xes.match(/<trace>/g) || []).length, 5);
  // XML bien formado: etiquetas balanceadas (log, trace, event, global) y atributos con comillas
  const abre = (t) => (xes.match(new RegExp(`<${t}[ >]`, 'g')) || []).length;
  const cierra = (t) => (xes.match(new RegExp(`</${t}>`, 'g')) || []).length;
  for (const t of ['log', 'trace', 'event', 'global']) assert.equal(abre(t), cierra(t), t);
  assert.ok(!/&(?!amp;|lt;|gt;|quot;)/.test(xes), 'ampersand sin escapar');
  for (const k of ['concept:name', 'time:timestamp', 'org:resource', 'lifecycle:transition', 'markov:state']) assert.ok(xes.includes(`key="${k}"`), k);
  assert.ok(xes.includes('value="start"') && xes.includes('value="complete"'));
});

test('el CSV tiene BOM, el encabezado de 7 columnas y una fila por actividad', () => {
  const filas = g.registrador.filas({ soloCerrados: true });
  const csv = exportarCSV(filas);
  assert.equal(csv.charCodeAt(0), 0xfeff);
  const lineas = csv.slice(1).trim().split('\r\n');
  assert.equal(lineas[0], COLUMNAS.join(','));
  assert.equal(lineas[0], 'Case_ID,Activity,Timestamp_Inicio,Timestamp_Fin,Resource_ID,Markov_State,Lifecycle');
  assert.equal(lineas.length - 1, filas.length);
  assert.ok(lineas.slice(1).every((l) => l.split(',').length === 7));
});

test('los textos con coma o comillas van entre comillas', () => {
  const csv = exportarCSV([{ Case_ID: 'VAG-1', Activity: 'a,b', Timestamp_Inicio: 'x', Timestamp_Fin: 'y', Resource_ID: 'di "q"', Markov_State: '', Lifecycle: 'complete' }], { bom: false });
  assert.ok(csv.includes('"a,b"'));
  assert.ok(csv.includes('"di ""q"""'));
});
