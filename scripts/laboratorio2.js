// Ejecución reproducible desde cualquier directorio; no instala dependencias.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const candidatos = [process.env.KILNMASTER_PYTHON, '.venv/Scripts/python.exe', '.venv/bin/python', 'python3', 'python'].filter(Boolean);
const python = candidatos.find(p => {
  if (p.includes('/') && !existsSync(p)) return false;
  return spawnSync(p, ['-c', 'import sys; assert sys.version_info >= (3, 11)'], { stdio: 'ignore' }).status === 0;
});
if (!python) throw new Error('No se encontró Python 3.11+. Cree .venv o defina KILNMASTER_PYTHON.');
const exe = python.includes('/') ? resolve(python) : python;
const parcial = process.argv.includes('--solo-metricas');
function ejecutar(programa, args) {
  const r = spawnSync(programa, args, { stdio: 'inherit', env: { ...process.env, PYTHONUTF8: '1' } });
  if (r.status !== 0) throw new Error(`Falló ${programa} ${args.join(' ')}: ${r.error?.message || r.status}`);
}
// Fallar antes de generar resultados si falta el entorno del análisis completo.
if (!parcial) ejecutar(exe, ['-c', 'import numpy, scipy, pandas, matplotlib, pm4py, shutil; assert shutil.which("dot"), "Falta Graphviz (dot) en PATH"']);
for (const [nombre, extra] of [['base_termico', []], ['controlado', ['--controlado']]]) {
  ejecutar(process.execPath, ['scripts/generarLog.js', `analisis/logs/${nombre}`, '300', '--semilla', '20260101', '--vagones', '5', ...extra]);
}
if (!parcial) {
  ejecutar(exe, ['analisis/markov_validacion.py']);
  ejecutar(exe, ['analisis/modelo_normativo.py']);
}
for (const nombre of ['base_termico', 'controlado']) {
  ejecutar(exe, ['analisis/mineria.py', `analisis/logs/${nombre}.csv`, nombre, ...(parcial ? ['--solo-metricas'] : [])]);
}
ejecutar(exe, ['analisis/comparar.py']);
console.log(parcial ? 'Datos y desempeño actualizados. Descubrimiento y conformidad de PM4Py pendientes.' : 'Laboratorio 2: análisis completo actualizado.');
