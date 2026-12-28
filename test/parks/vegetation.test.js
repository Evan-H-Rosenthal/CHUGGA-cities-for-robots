import test from 'node:test';
import assert from 'node:assert/strict';
import { seededRandom } from '../../src/engine/geometry/street-vectors.js';
import { polygon, line, union, intersection, point } from '../../src/engine/geometry/geometry.js';
import { treeRecord, treeArchetypes, canopyFootprint } from '../../src/engine/furnishings/tree-model.js';
import { plantVegetation, linearPlanting, perimeterPlanting } from '../../src/engine/furnishings/vegetation.js';
const region=polygon([[0,0],[60,0],[60,40],[0,40]]);
test('five tree archetypes mature proportionally and retain separate geometry',()=>{
  for(const [archetype,ranges] of Object.entries(treeArchetypes)){
    const young=treeRecord({position:[0,0],archetype,maturity:0,variationSeed:'same'});
    const old=treeRecord({position:[0,0],archetype,maturity:1,variationSeed:'same'});
    assert(old.height>young.height&&old.trunkDiameter>young.trunkDiameter&&old.canopy.dimensions[0]>young.canopy.dimensions[0]);
    assert(old.height<=ranges.height[1]&&old.collision.radius===old.trunkDiameter/2);
    assert.deepEqual(old,treeRecord({position:[0,0],archetype,maturity:1,variationSeed:'same'}));
  }
});
test('seeded groves respect low foliage clearance and union coverage',()=>{
  const path=line([[0,20],[60,20]]).buffer(2);
  const settings={region,domain:region,seed:'grove',palette:['broadCanopy','coniferous'],target:[.6,.6],method:'grove',density:.5,protectedGround:path};
  const result=plantVegetation({...settings,random:seededRandom('grove')});
  assert(result.trees.length>0);
  assert.deepEqual(result,plantVegetation({...settings,random:seededRandom('grove')}));
  assert(Math.abs(result.statistics.coverage-intersection(region,union(result.trees.map(canopyFootprint))).getArea()/region.getArea())<1e-8);
  assert(result.trees.every(t=>!point(t.position).buffer(t.trunkDiameter/2).intersects(path)));
  assert(result.trees.every(t=>t.canopy.baseHeight>=2.5||!canopyFootprint(t).intersects(path)));
  assert(linearPlanting(line([[0,0],[20,0]]),5).length===4);
  assert(perimeterPlanting(region,10).length===20);
});
