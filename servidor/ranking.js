// El adaptador publica la tabla solo si la versión leída sigue vigente.
export async function atenderRanking(req, datos) {
  const json = (v, status = 200) => Response.json(v, { status, headers: { 'Cache-Control': 'no-store' } });
  if (req.method === 'GET') return json((await datos.leer()).filas);
  if (req.method !== 'POST') return json({ error: 'Método no válido' }, 405);
  let entrada;
  try { entrada = await req.json(); } catch { return json({ error: 'JSON no válido' }, 400); }
  const nombre = typeof entrada?.nombre === 'string' ? entrada.nombre.trim().normalize('NFC') : '';
  const puntos = entrada?.puntos;
  if (!/^[\p{L}\p{N} _.-]{1,20}$/u.test(nombre) || !Number.isSafeInteger(puntos) || Math.abs(puntos) > 10000000)
    return json({ error: 'Nombre o puntaje no válido' }, 400);
  const clave = nombre.toLocaleLowerCase('es');
  for (let intento = 0; intento < 8; intento++) {
    const { filas, version } = await datos.leer();
    const previo = filas.find(f => f.nombre.toLocaleLowerCase('es') === clave);
    if (previo && previo.puntos >= puntos) return json({ mejor: previo.puntos });
    if (previo) previo.puntos = puntos;
    else filas.push({ nombre, puntos });
    filas.sort((a, b) => b.puntos - a.puntos || a.nombre.localeCompare(b.nombre, 'es'));
    if (await datos.guardar(filas, version)) return json({ mejor: puntos });
  }
  return json({ error: 'Reintenta en un momento' }, 503);
}
