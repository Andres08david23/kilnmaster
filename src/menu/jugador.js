import './jugador.css';

const dialogo = document.createElement('dialog');
dialogo.id = 'mesa-operador';
dialogo.setAttribute('aria-labelledby', 'mesa-titulo');
document.body.append(dialogo);
for (const evento of ['keydown','keyup','pointerdown','pointerup','mousedown','mouseup','touchstart','touchend']) dialogo.addEventListener(evento, e => e.stopPropagation());
const api = '/.netlify/functions/ranking';
let alias = '';
try { alias = localStorage.getItem('km-alias') || ''; } catch {}
export const menuAbierto = () => dialogo.open;
const cerrar = () => dialogo.close();
function nodo(tag, texto) {
  const n = document.createElement(tag); n.textContent = texto; return n;
}
function panel(titulo) {
  const h = nodo('h2', titulo); h.id = 'mesa-titulo';
  dialogo.replaceChildren(h);
  if (!dialogo.open) dialogo.showModal();
}
function boton(texto, accion, secundario = false) {
  const b = nodo('button', texto); b.type = 'button';
  if (secundario) b.className = 'secundario';
  b.onclick = accion; return b;
}
export function identificar(iniciar) {
  panel('Nombre del jugador');
  const form = document.createElement('form');
  const label = nodo('label', 'Alias público (1 a 20 caracteres)');
  const campo = document.createElement('input');
  campo.required = true; campo.maxLength = 20; campo.value = alias; campo.autocomplete = 'off';
  campo.oninput = () => campo.setCustomValidity('');
  label.append(campo);
  const jugar = nodo('button', 'Iniciar turno');
  form.append(label, nodo('p', 'Cada alias tiene una fila compartida. El ranking conserva tu mayor puntaje en un turno terminado. Elige un nombre único.'), jugar, boton('Volver', cerrar, true));
  form.onsubmit = e => {
    e.preventDefault();
    const valor = campo.value.trim().normalize('NFC');
    if (!/^[\p{L}\p{N} _.-]{1,20}$/u.test(valor)) {
      campo.setCustomValidity('Usa letras, números, espacios, punto, guion o guion bajo.'); campo.reportValidity(); return;
    }
    alias = valor;
    try { localStorage.setItem('km-alias', alias); } catch {}
    cerrar(); iniciar();
  };
  dialogo.append(form); campo.focus();
}
const pasos = [
  ['El primer vagón', 'Toca un vagón para realizar la acción de su zona. Empieza con el supervisor activo: bloquea órdenes que romperían la secuencia.', '¿Qué operación corresponde a Z1?', ['Precalentar', 'Descargar'], 0, 'La carga se precalienta en Z1 antes de pasar a cocción.'],
  ['Mantén el circuito en movimiento', 'La carga pasa de Z1 a Z2/Z3 (cocción), luego a Z4 (enfriamiento) y termina en R1. Avanza cuando el vagón esté listo y haya una posición libre.', 'Z2 está ocupada. ¿Qué harías?', ['Agregar otro vagón', 'Liberar la zona de destino'], 1, 'Atiende el vagón que ocupa la zona siguiente. Llenar el último hueco puede bloquear todo el circuito.'],
  ['Repara una avería', 'Una fisura o sobrecocción puede quebrar el vagón. Abre su panel y usa la consola de reparación. P equivale a precalentar, C a cocer y E a enfriar.', 'Elige una receta válida.', ['PE', 'PCCE'], 1, 'La receta acepta una P, entre una y tres C y una E. También sirven PCE y PCCCE.'],
  ['Cierra el turno', 'En R1 clasifica y descarga. Vigila el puntaje y el tiempo. Las metas de los tres turnos son 400, 700 y 1000 puntos. Puedes pausar para leer la planta.', '¿Qué marca entra en el ranking?', ['El mejor turno terminado', 'Las cargas del generador de log'], 0, 'Cada turno terminado compite con tu propio récord. Los empates en puntos comparten puesto.'],
];
export function tutorial(i = 0) {
  const [titulo, texto, pregunta, opciones, correcta, motivo] = pasos[i];
  panel('Cómo jugar · ' + (i + 1) + ' de ' + pasos.length);
  const feedback = nodo('p', ''); feedback.setAttribute('aria-live','polite');
  const avanzar = boton(i === pasos.length - 1 ? 'Terminar tutorial' : 'Continuar', () => i === pasos.length - 1 ? cerrar() : tutorial(i+1));
  avanzar.hidden = true;
  dialogo.append(nodo('h3',titulo), nodo('p',texto), nodo('strong',pregunta), document.createElement('br'));
  opciones.forEach((op,j) => dialogo.append(boton(op, () => {
    feedback.textContent = j === correcta ? motivo : 'Revisa la situación y prueba la otra opción.';
    avanzar.hidden = j !== correcta;
  },true)));
  dialogo.append(feedback,avanzar,boton('Volver al menú',cerrar,true));
}
async function peticion(opciones) {
  const r = await fetch(api, { cache: 'no-store', signal: AbortSignal.timeout(10000), ...opciones });
  if (!r.ok) throw new Error('ranking');
  return r.json();
}
export async function registrarTurno(puntos) {
  if (!alias) throw new Error('Falta el alias');
  const r = await peticion({ method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({nombre:alias,puntos}) });
  return alias + ' · Récord global: ' + r.mejor + ' pts';
}
export async function ranking() {
  panel('Ranking global');
  const estado = nodo('p','Consultando los puntajes…');
  const lista = document.createElement('div');
  dialogo.append(estado,lista,boton('Actualizar',ranking,true),boton('Cerrar',cerrar));
  try {
    const filas = await peticion();
    if (!Array.isArray(filas)) throw new Error('respuesta');
    estado.textContent = filas.length ? 'Mejor turno de cada alias · De mayor a menor puntaje.' : 'Aún no hay marcas. Termina un turno para registrar la primera.';
    if (!filas.length) return;
    const tabla = document.createElement('table');
    const cab = tabla.insertRow();
    ['Puesto','Jugador','Puntos'].forEach(t => cab.append(nodo('th',t)));
    let puesto = 0;
    filas.forEach((f,i) => {
      if (!i || filas[i-1].puntos !== f.puntos) puesto = i+1;
      const row = tabla.insertRow();
      [puesto,f.nombre,f.puntos].forEach(t => row.append(nodo('td',String(t))));
    });
    lista.append(tabla);
  } catch { estado.textContent = 'Ranking sin conexión. Comprueba la conexión y pulsa Actualizar.'; }
}
