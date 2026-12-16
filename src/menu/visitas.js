const indicador = document.createElement('small');
indicador.id = 'visitas';
indicador.textContent = 'Visitantes: …';
indicador.title = 'Navegadores distintos que han abierto esta versión';
document.body.append(indicador);
async function contar() {
  try {
    let id = localStorage.getItem('km-visitante');
    if (!id) {
      id = Array.from(crypto.getRandomValues(new Uint8Array(16)), x => x.toString(16).padStart(2,'0')).join('');
      localStorage.setItem('km-visitante',id);
    }
    const res = await fetch('/.netlify/functions/visitas', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({id}), signal:AbortSignal.timeout(10000) });
    if (!res.ok) throw Error();
    const { total } = await res.json();
    if (!Number.isSafeInteger(total)) throw Error();
    indicador.textContent = 'Visitantes: ' + total;
  } catch { indicador.textContent = 'Visitantes: —'; }
}
contar();
document.addEventListener('visibilitychange', () => { if (!document.hidden) contar(); });
