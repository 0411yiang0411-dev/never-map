import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';
import {patchEndpointEditor} from '../src/endpoint-renderer.mjs';

for(const mode of ['dev','prod'])test('only two handles on routed connectors in '+mode,()=>{
  const dir=new URL('../node_modules/@excalidraw/excalidraw/dist/'+mode+'/',import.meta.url);
  const hits=readdirSync(dir).filter(n=>n.endsWith('.js')).map(n=>patchEndpointEditor(readFileSync(new URL(n,dir),'utf8'))).filter(Boolean);
  assert.deepEqual(hits.map(s=>s.split('customData?.nmLink').length-1).sort(),[2,9]);
});
