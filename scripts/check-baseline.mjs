import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';

const [reference, candidate] = process.argv.slice(2);
if (!reference || !candidate || reference === candidate) {
  throw Error('Supply two distinct run directories or a pinned JSON file and a run directory');
}
const read = file => JSON.parse(fs.readFileSync(file,'utf8'));
const hash = data => createHash('sha256').update(data).digest('hex');
const pinned = reference.endsWith('.json') ? read(reference) : null;
const seeds = ['1622297815','2378081591','2830733702','2869955579','540810844'];
if (pinned) assert.deepEqual(Object.keys(pinned.cases).sort(),seeds);
const full = ['2869955579','540810844'];
function verify(root,seed) {
  const dir = root+'/'+seed;
  const m = read(dir+'/manifest.json');
  assert.equal(m.complete,true,dir+' incomplete');
  assert.equal(m.seed,seed);
  assert.equal(m.changes,'');
  assert.equal(m.engine,hash(fs.readFileSync(dir+'/engine.mjs')));
  const stages = ['terrain','streets','roads','routing'];
  if (full.includes(seed)) stages.push('buildings','ground','furniture','clearance','access');
  assert.deepEqual(Object.keys(m.hashes).sort(),stages.sort());
  for (const stage of stages) {
    const bytes = gunzipSync(fs.readFileSync(dir+'/'+stage+'.json.gz'));
    assert.equal(hash(bytes),m.hashes[stage],dir+'/'+stage+' damaged');
  }
  return m;
}
for (const seed of seeds) {
  const before = pinned ? {...pinned.common,...pinned.cases[seed]} : verify(reference,seed);
  const after = verify(candidate,seed);
  if (!pinned) {
    for (const key of ['revision','runner','engine']) assert.equal(before[key],after[key],seed+' changed '+key);
  }
  for (const field of ['schema','checkpoint','inputs','lock','node','platform','arch']) {
    assert.deepEqual(after[field],before[field],seed+' changed '+field);
  }
  for (const field of ['engine','runner','revision']) {
    if (after[field] !== before[field]) console.log(seed,field,'changed',after[field]);
  }
  for (const [name,expected] of Object.entries(before.hashes)) {
    assert.equal(after.hashes[name],expected,seed+' changed '+name);
  }
  console.log(seed,'matched',Object.keys(before.hashes).join(', '));
}
