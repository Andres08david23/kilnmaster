// Descarga en el navegador (la única función de telemetría que usa el DOM): Blob + enlace temporal.
// No hay servidor: funciona igual en `npm run dev`, en `npm run preview` y en la previsualización del aula virtual.
import { PROYECTO } from '../config.js';

export function nombreArchivo(semilla, extension, sufijo = '') {
  const fecha = new Date().toISOString().slice(0, 10); // solo para el nombre del archivo; el log usa el reloj de simulación
  return `${PROYECTO}_semilla${semilla}${sufijo}_${fecha}.${extension}`;
}

export function descargar(nombre, contenido, tipo = 'text/plain;charset=utf-8') {
  const blob = new Blob([contenido], { type: tipo });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nombre; a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 500);
}
