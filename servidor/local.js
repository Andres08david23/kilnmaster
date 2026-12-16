import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { atenderRanking } from './ranking.js';

const ruta = '.ranking-local.json';
const datos = {
  leer() {
    return existsSync(ruta) ? JSON.parse(readFileSync(ruta, 'utf8')) : { filas: [], version: 0 };
  },
  guardar(filas, version) {
    if (this.leer().version !== version) return false;
    writeFileSync(ruta + '.tmp', JSON.stringify({ filas, version: version + 1 }));
    renameSync(ruta + '.tmp', ruta);
    return true;
  },
};

function instalar(server) {
  server.middlewares.use('/.netlify/functions/ranking', async (req, res, next) => {
    try {
      let body = '';
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 2048) { res.statusCode = 413; res.end(); return; }
      }
      const r = await atenderRanking(new Request('http://localhost/ranking', {
        method: req.method, body: body || undefined,
      }), datos);
      res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(await r.text());
    } catch (e) { next(e); }
  });
}
export const rankingLocal = { name: 'ranking-local', configureServer: instalar, configurePreviewServer: instalar };
