// Exportación del Event Log a CSV: separador coma, UTF-8 con BOM (para Excel), encabezado fijo y una fila por actividad.
import { COLUMNAS } from './registrador.js';

const celda = (v) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

// filas: arreglo de objetos con las columnas de COLUMNAS. bom = true agrega U+FEFF al inicio.
export function exportarCSV(filas, { bom = true } = {}) {
  const lineas = [COLUMNAS.join(',')];
  for (const f of filas) lineas.push(COLUMNAS.map((c) => celda(f[c])).join(','));
  return (bom ? '﻿' : '') + lineas.join('\r\n') + '\r\n';
}
