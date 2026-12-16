// Un botón HTML conserva el gesto directo del usuario también en pantallas táctiles.
const control = document.getElementById('control-pantalla');
const boton = control.querySelector('button');
const aviso = control.querySelector('[role="status"]');
const raiz = document.documentElement;
let contexto = null;

function activa() {
  return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
}

function sincronizar() {
  const disponible = document.fullscreenEnabled ?? document.webkitFullscreenEnabled;
  control.hidden = !contexto || disponible === false ||
    !(raiz.requestFullscreen || raiz.webkitRequestFullscreen);
  boton.textContent = activa() ? 'Salir de pantalla completa' : 'Pantalla completa';
  boton.setAttribute('aria-pressed', String(activa()));
}

export function mostrarControlPantalla(nuevoContexto) {
  if (contexto === nuevoContexto) return;
  contexto = nuevoContexto;
  control.dataset.contexto = contexto || '';
  aviso.textContent = '';
  sincronizar();
}

boton.addEventListener('click', async () => {
  aviso.textContent = '';
  try {
    if (activa()) {
      await (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    } else {
      await (raiz.requestFullscreen || raiz.webkitRequestFullscreen).call(raiz);
    }
  } catch {
    aviso.textContent = 'El navegador no permitió cambiar la pantalla.';
  }
  sincronizar();
});
for (const evento of ['keydown', 'keyup']) {
  boton.addEventListener(evento, e => {
    if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
  });
}
for (const evento of ['fullscreenchange', 'webkitfullscreenchange']) {
  document.addEventListener(evento, sincronizar);
}
