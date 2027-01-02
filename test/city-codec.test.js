import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, existsSync} from 'node:fs';
import {join} from 'node:path';
import {parseCity, serializeCity} from '../src/contracts/city/codec.js';
import {readCity, writeCity} from '../src/contracts/city/io.mjs';

function city() {
  return {format:'chugga-city',version:'0.1.0',profile:'terrain',
    source:{kind:'authored',seed:'42',checkpoint:'fixture',revision:null,inputs:[]},
    frame:{units:'meters',origin:[0,0],x:'right',y:'down',z:'up',width:10,height:10},
    terrain:{groundZ:0,waterZ:-.4,land:[{id:'land:all',geometry:{type:'Polygon',
      coordinates:[[[0,0],[10,0],[10,10],[0,10],[0,0]]]}}],water:[],greens:[]},
    extensions:{example:{z:[2,1],a:-0,'2':'two','10':'ten'}}};
}
test('canonical bytes sort keys recursively and preserve array order', () => {
  const a=city(), b=Object.fromEntries(Object.entries(a).reverse());
  b.extensions={example:{'10':'ten','2':'two',a:0,z:[2,1]}};
  const bytes=serializeCity(a);
  assert.equal(bytes,serializeCity(b));
  assert.equal(bytes,serializeCity(parseCity(bytes)));
  assert.ok(bytes.indexOf('"10"')<bytes.indexOf('"2"'));
  assert.ok(bytes.endsWith('\n')&&!bytes.endsWith('\n\n')&&!bytes.includes('\r'));
  b.extensions.example.z.reverse();
  assert.notEqual(bytes,serializeCity(b));
  assert.deepEqual(parseCity(bytes).extensions.example.z,[2,1]);
});
test('invalid JSON and invalid documents are rejected', () => {
  assert.throws(()=>parseCity('{'),SyntaxError);
  assert.throws(()=>parseCity('{"version":"bad"}'),/format: unsupported/);
  const value=city(); value.frame.width=Infinity;
  assert.throws(()=>serializeCity(value));
});
test('exclusive UTF-8 writes validate before creating a file', () => {
  const dir=mkdtempSync(join('Workspace','TASK-012-codec-'));
  const path=join(dir,'terrain.city'), rejected=join(dir,'invalid.city');
  const value=city();
  writeCity(path,value);
  assert.deepEqual(readCity(path),parseCity(serializeCity(value)));
  const bytes=readFileSync(path,'utf8');
  assert.equal(bytes,serializeCity(value));
  assert.throws(()=>writeCity(path,value),{code:'EEXIST'});
  assert.equal(readFileSync(path,'utf8'),bytes);
  value.source.seed='';
  assert.throws(()=>writeCity(rejected,value));
  assert.equal(existsSync(rejected),false);
});
