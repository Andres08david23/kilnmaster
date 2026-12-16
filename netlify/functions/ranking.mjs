import { getStore } from '@netlify/blobs';
import { atenderRanking } from '../../servidor/ranking.js';

export default function ranking(req) {
  const store = getStore({ name: 'kilnmaster-ranking', consistency: 'strong' });
  return atenderRanking(req, {
    async leer() {
      const r = await store.getWithMetadata('marcas', { type: 'json' });
      return { filas: r?.data ?? [], version: r?.etag };
    },
    async guardar(filas, version) {
      const r = await store.setJSON('marcas', filas, version ? { onlyIfMatch: version } : { onlyIfNew: true });
      return r.modified;
    },
  });
}
