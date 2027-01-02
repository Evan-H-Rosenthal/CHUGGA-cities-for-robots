import test from 'node:test';
import assert from 'node:assert/strict';
import {validateCity} from '../src/contracts/city/validate.js';

const ring = (x1,y1,x2,y2) => [[x1,y1],[x2,y1],[x2,y2],[x1,y2],[x1,y1]];
const polygon = (...rings) => ({type:'Polygon',coordinates:rings});
const record = (id, geometry, extra={}) => ({id,geometry,...extra});
function fixture() {
  return {format:'chugga-city',version:'0.1.0',profile:'terrain',
    source:{kind:'authored',seed:'42',checkpoint:'fixture',revision:null,inputs:[]},
    frame:{units:'meters',origin:[0,0],x:'right',y:'down',z:'up',width:10,height:10},
    terrain:{groundZ:0,waterZ:-.4,
      land:[record('land:bank',polygon(ring(0,0,4,10))),record('land:island',polygon(ring(5,3,6,5)))],
      water:[record('water:river',polygon(ring(4,0,10,10),ring(5,3,6,5)),{kind:'river'})],
      greens:[record('green:park',polygon(ring(1,1,2,2)),{kind:'park',landId:'land:bank'})]}};
}
test('valid island and touching boundaries preserve original input', () => {
  const city=fixture(), before=JSON.stringify(city);
  assert.equal(validateCity(city),city);
  assert.equal(JSON.stringify(city),before);
});
test('empty water and all land', () => {
  const city=fixture();
  city.terrain.land=[record('land:all',polygon(ring(0,0,10,10)))];
  city.terrain.water=[]; city.terrain.greens=[];
  assert.equal(validateCity(city),city);
});
for (const [name, edit, pattern] of [
  ['missing field', c=>delete c.frame.width, /frame.width: missing field/],
  ['unsupported version', c=>c.version='9', /version: unsupported version/],
  ['duplicate ID', c=>c.terrain.land.push(c.terrain.land[0]), /duplicate ID land:bank/],
  ['broken link', c=>c.terrain.greens[0].landId='land:missing', /landId: expected land reference/],
  ['wrong-kind link', c=>c.terrain.greens[0].landId='water:river', /landId: expected land reference/],
  ['invalid hole', c=>c.terrain.water[0].geometry.coordinates[1]=ring(1,1,2,2), /invalid polygon geometry/],
  ['bow tie', c=>c.terrain.land[0].geometry=polygon([[0,0],[4,10],[4,0],[0,10],[0,0]]), /invalid polygon geometry/],
  ['outside point', c=>c.terrain.land[0].geometry.coordinates[0][1][0]=11, /outside frame/],
  ['gap', c=>c.terrain.water[0].geometry.coordinates[0]=ring(4.1,0,10,10), /foundation does not cover frame/],
  ['overlap', c=>c.terrain.water[0].geometry.coordinates[0]=ring(3.9,0,10,10), /overlap with land:bank/],
  ['nonfinite', c=>c.frame.width=Infinity, /finite JSON number/],
  ['unclosed', c=>c.terrain.land[0].geometry.coordinates[0].pop(), /unclosed ring/],
  ['unknown field', c=>c.terrain.extra=1, /terrain.extra: unknown field/],
  ['lossy value', c=>c.diagnostics={bad:undefined}, /expected JSON value/],
]) test(name, () => { const city=fixture(); edit(city); assert.throws(()=>validateCity(city),pattern); });
