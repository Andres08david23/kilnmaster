import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BlobsServer } from '@netlify/blobs/server';
import { setEnvironmentContext } from '@netlify/blobs';
import ranking from '../netlify/functions/ranking.mjs';

test('el ranking compartido ordena marcas y conserva el mayor turno de cada alias', async () => {
  const dir = await mkdtemp(join(tmpdir(),'kilnmaster-test-'));
  const blobs = new BlobsServer({ directory:dir, token:'prueba', logger:()=>{} });
  const { port } = await blobs.start();
  const url = 'http://127.0.0.1:' + port;
  setEnvironmentContext({ siteID:'kilnmaster', token:'prueba', edgeURL:url, uncachedEdgeURL:url });
  const guardar = (nombre,puntos) => ranking(new Request('http://localhost/ranking', {
    method:'POST',body:JSON.stringify({ nombre,puntos }),
  }));
  try {
    assert.equal((await guardar('Ana',410)).status,200);
    assert.equal((await guardar('ANA',130)).status,200);
    assert.equal((await guardar('Juan',700)).status,200);
    assert.equal((await guardar('',500)).status,400);
    assert.deepEqual(await (await ranking(new Request('http://localhost/ranking'))).json(),[
      {nombre:'Juan',puntos:700},{nombre:'Ana',puntos:410},
    ]);
  } finally {
    await blobs.stop(); await rm(dir,{recursive:true,force:true});
  }
});
