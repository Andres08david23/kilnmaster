// Genera un Event Log con el modo rápido desde la terminal (mismo núcleo que el botón "Generar log" del título).
// Uso: node scripts/generarLog.js <salida-sin-extension> [casos] [--controlado] [--semilla N] [--vagones 3|4|5]
//   node scripts/generarLog.js analisis/logs/base 300
//   node scripts/generarLog.js analisis/logs/controlado 300 --controlado
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { generarLog } from '../src/juego/generadorLog.js';
import { exportarCSV } from '../src/telemetria/exportarCSV.js';
import { exportarXES } from '../src/telemetria/exportarXES.js';

const args = process.argv.slice(2);
const salida = args[0] || 'analisis/logs/partida';
const casos = Number(args[1]) || 300;
const controlado = args.includes('--controlado');
const iS = args.indexOf('--semilla');
const opciones = { casos, enfriamientoControlado: controlado };
if (iS >= 0) opciones.semillaMarkov = Number(args[iS + 1]);
const iV = args.indexOf('--vagones');
if (iV >= 0) opciones.vagones = Number(args[iV + 1]);
const t0 = Date.now();
const g = generarLog(opciones);
if (g.cerrados !== casos) throw new Error(`Se cerraron ${g.cerrados} de ${casos} casos`);
mkdirSync(dirname(salida), { recursive: true });
writeFileSync(`${salida}.csv`, exportarCSV(g.registrador.filas({ soloCerrados: true })));
writeFileSync(`${salida}.xes`, exportarXES(g.registrador, { soloCerrados: true }));
const r = g.sim.resumenFase2();
console.log(`${salida}: ${g.sim.casosCerrados} casos cerrados, ${g.registrador.filas({ soloCerrados: true }).length} actividades, ` +
  `${g.sim.reloj.ahora.toFixed(0)} s de simulación, k = ${g.sim.k}, ${Date.now() - t0} ms`);
const resultados = g.registrador.resultadosCerrados();
console.log('Resultados de casos cerrados:', resultados, '· ciclo medio', r.cicloMedio.toFixed(1), 's · pasos medios', r.pasosMedios.toFixed(2), '(útiles', r.pasosUtilesMedios.toFixed(2), ', t =', r.t.toFixed(2), ')');
console.log('Chi-cuadrado:', r.chi.chi2.toFixed(2), 'gl', r.chi.gl, 'p', r.chi.valorP.toFixed(3), '·', r.chi.conclusion);
console.log('Espera por zona (s):', Object.fromEntries(Object.entries(r.esperaZona).map(([k, v]) => [k, +v.toFixed(1)])));
