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
const planta = new URL('./imagenes/planta-insignias-markov.png', import.meta.url).href;
const panelVagon = new URL('./imagenes/hud-vagon-F-S.png', import.meta.url).href;
const finTurno = new URL('./imagenes/resultados.png', import.meta.url).href;
const pasos = [
  ['Conoce la planta', planta, '210 70 555 300', 'Las máquinas preparan la arcilla al fondo. Los vagones circulan por los rieles que ves delante.', 'Empieza a velocidad ×1 y deja el supervisor activo. Usa Pausa si quieres observar la planta.'],
  ['Molienda', planta, '406 76 132 95', 'La tolva recibe la arcilla. La molienda deshace los terrones y entrega el material a la extrusora por la cinta.', 'Toca la máquina para consultar su estado. El botón Lín. ON/OFF controla el arranque automático de la línea.'],
  ['Extrusora', planta, '486 111 114 81', 'La extrusora da forma a la arcilla y la hace salir como una barra continua hacia la cortadora.', 'Si la máquina muestra Falla, tócala para solicitar la reparación.'],
  ['Cortadora', planta, '550 142 105 85', 'La cuchilla divide la barra en ladrillos antes de que pasen a la etapa del horno.', 'Observa el estado de la máquina. Cuando la línea está funcionando, puedes concentrarte en mover los vagones.'],
  ['Precalienta, cuece y enfría', planta, '352 123 255 152', 'El vagón se precalienta en Z1, pasa por la cocción en Z2/Z3 y se enfría en Z4.', 'Toca el vagón para ejecutar su acción disponible. Si aún está procesando, espera. Si la siguiente zona está ocupada, atiende al vagón que va delante.'],
  ['Repara un vagón', panelVagon, '0 0 960 540', 'Cuando el vagón esté Quebrado, tócalo para abrir su panel y la consola de reparación.', 'Pulsa P, C y E en ese orden y luego Enviar. Si te equivocas usa Borrar. También puedes usar dos o tres C.'],
  ['Descarga y revisa tus puntos', finTurno, '0 0 960 540', 'Al salir del horno, la carga se clasifica en R1. Toca el vagón cuando esté listo para descargar.', 'Al terminar el turno, abre Ranking global para ver tu puesto. Cada alias conserva su mejor turno.'],
];
export function tutorial(i = 0) {
  const [titulo, imagen, vista, descripcion, accion] = pasos[i];
  panel('Cómo jugar · ' + (i + 1) + ' de ' + pasos.length);
  const ns = 'http://www.w3.org/2000/svg';
  const marco = document.createElementNS(ns, 'svg');
  marco.setAttribute('viewBox', vista);
  marco.setAttribute('role','img');
  marco.setAttribute('aria-label', titulo + ' en el simulador');
  marco.classList.add('guia-imagen');
  const foto = document.createElementNS(ns, 'image');
  foto.setAttribute('href', imagen);
  foto.setAttribute('width','960'); foto.setAttribute('height','540');
  marco.append(foto);
  const cuerpo = document.createElement('div');
  cuerpo.className = 'guia-cuerpo';
  const palabras = document.createElement('div');
  palabras.append(nodo('h3',titulo),nodo('p',descripcion),nodo('p',accion));
  cuerpo.append(marco,palabras);
  dialogo.append(cuerpo);
  if (i) dialogo.append(boton('Anterior', () => tutorial(i-1), true));
  dialogo.append(boton(i === pasos.length-1 ? 'Terminar guía' : 'Siguiente', () => i === pasos.length-1 ? cerrar() : tutorial(i+1)));
  if (i < pasos.length-1) dialogo.append(boton('Cerrar',cerrar,true));
  dialogo.scrollTop = 0;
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
