import { getStore } from '@netlify/blobs';
import { contarVisita } from '../../servidor/visitas.js';
export default function visitas(req) {
  return contarVisita(req, async id => {
    const store = getStore({name:'kilnmaster-visitantes', consistency:'strong'});
    await store.set(id,'1',{onlyIfNew:true});
    return (await store.list()).blobs.length;
  });
}
