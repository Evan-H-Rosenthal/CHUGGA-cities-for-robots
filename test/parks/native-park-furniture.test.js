import test from 'node:test';
import assert from 'node:assert/strict';
import { polygon,line,subtract,empty,intersection,union } from '../../src/engine/geometry/geometry.js';
import { furnishNativePark } from '../../src/engine/parks/native-park-furniture.js';

test('native large park furniture preserves paths and avoids entrances and other obstacles',()=>{
  const region=polygon([[0,0],[110,0],[110,90],[0,90]]);
  const centerlines=[line([[0,45],[110,45]]),line([[55,0],[55,90]])];
  const paths=intersection(region,union(centerlines.map(route=>route.buffer(1.5))));
  const fence=region.getBoundary().buffer(.225);
  const grass=subtract(region,union([paths,fence]));
  const gate={transition:line([[0,45],[5,45]]).buffer(1.5)};
  const input={id:'native-park-1',region,grass,paths,centerlines,entrances:[gate],sidewalk:empty,fence,road:empty,seed:'42'};
  const result=furnishNativePark(input),repeat=furnishNativePark(input);
  assert(result.count>0);
  assert(result.furnitureCounts.bench>0&&result.furnitureCounts.streetlight>0);
  assert.deepEqual(result.items.map(i=>[i.id,i.center]),repeat.items.map(i=>[i.id,i.center]));
  assert(result.items.every(i=>['tree','bench','trashBin','streetlight'].includes(i.kind)));
  for(const item of result.items){
    const occupied=item.occupiedShape??item.shape;
    assert(grass.covers(occupied));
    assert(intersection(occupied,paths).getArea()<.0001);
    assert(intersection(occupied,gate.transition).getArea()<.0001);
  }
});
