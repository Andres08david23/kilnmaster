export async function contarVisita(req, registrar) {
  if (req.method !== 'POST') return new Response(null,{status:405});
  const dato = await req.json().catch(() => null);
  if (typeof dato?.id !== 'string' || !/^[0-9a-f]{32}$/.test(dato.id)) return new Response(null,{status:400});
  return Response.json({total:await registrar(dato.id)}, {headers:{'Cache-Control':'no-store'}});
}
