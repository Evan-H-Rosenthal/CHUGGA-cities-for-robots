import test from 'node:test';
import assert from 'node:assert/strict';
import { line,polygon,empty,write } from '../src/city/semantics/geometry.js';
import { refineRoadNetwork } from '../src/city/semantics/road-refinement.js';
import { intersectionLegs } from '../src/city/semantics/links.js';
const bounds=polygon([[0,0],[100,0],[100,100],[0,100]]);
const options={bounds,water:empty,protectedGround:empty};
const coords=streets=>Object.fromEntries(Object.entries(streets).map(([kind,routes])=>[kind,routes.map(r=>r.getCoordinates())]));

test('close return-loop intersections are consolidated without changing a protected receiving road',()=>{
  const receiver=line([[50,5],[50,50],[50,80]]);
  const stem=line([[10,53],[46,53],[50,53],[52,50],[50,50]]);
  const streets={major:[receiver],minor:[stem],oneway:[]};
  const result=refineRoadNetwork(streets,options);
  assert.deepEqual(write(result.streets.major[0]),write(receiver));
  assert(result.diagnostics.repairs.some(r=>r.reason==='trim-redundant-terminal-loop'));
  assert(result.diagnostics.after.components<=result.diagnostics.before.components);
  assert(result.diagnostics.after.counts.closeJunctions<result.diagnostics.before.counts.closeJunctions);
  assert.deepEqual(result.diagnostics,refineRoadNetwork(streets,options).diagnostics);
});

test('coastal bend and tiny intersecting terminal segments contribute only real outgoing arms',()=>{
  const streets={coastal:[line([[10,45],[50,45],[50.35,45.15],[90,60]])],minor:[line([[50,45],[50,85]])]};
  const junctions=intersectionLegs(coords(streets),bounds,.75,true);
  assert.equal(junctions.length,1);
  assert.equal(junctions[0].legs.length,3);
  assert.equal(new Set(junctions[0].legs.map(l=>l.route+':'+l.sign)).size,3);
});

test('an ordinary diagonal intersection and meaningful dead end retain their centerlines',()=>{
  const streets={major:[line([[5,50],[95,50]])],minor:[line([[20,20],[50,50],[80,80]]),line([[72,50],[72,67]])]};
  const result=refineRoadNetwork(streets,options);
  assert.deepEqual(Object.values(result.streets).flat().map(write),Object.values(streets).flat().map(write));
});
test('opposing nearby stems are locally consolidated into one four-way junction',()=>{
  const receiver=line([[5,50],[95,50]]);
  const streets={main:[receiver],minor:[line([[30,5],[30,50]]),line([[35,95],[35,50]])]};
  const result=refineRoadNetwork(streets,options);
  assert(result.diagnostics.repairs.some(r=>r.reason==='consolidate-close-junction'));
  assert.deepEqual(write(result.streets.main[0]),write(receiver));
  assert.equal(intersectionLegs(coords(result.streets),bounds,.75,true).length,1);
});
test('a circular receiving road remains protected during approach refinement',()=>{
  const ring=line(Array.from({length:65},(_,i)=>[50+25*Math.cos(i*Math.PI/32),50+25*Math.sin(i*Math.PI/32)]).map((p,i,a)=>i===64?a[0]:p));
  const stem=line([[95,35],[80,45],[75,50]]);
  const streets={oneway:[ring],minor:[stem]};
  const result=refineRoadNetwork(streets,{...options,radialConfigurations:new Map([[ring,'roundabout']])});
  assert.deepEqual(write(result.streets.oneway[0]),write(ring));
  assert(result.diagnostics.after.components<=result.diagnostics.before.components);
});
test('same-side staggered terminal junctions can gain room without moving their primary road',()=>{
  const receiver=line([[5,50],[95,50]]);
  const streets={main:[receiver],minor:[line([[30,5],[30,50]]),line([[35,5],[35,50]])]};
  const result=refineRoadNetwork(streets,options);
  assert(result.diagnostics.repairs.some(r=>r.reason==='separate-close-junction'));
  assert.deepEqual(write(result.streets.main[0]),write(receiver));
  assert(result.diagnostics.after.minimumSpacing>result.diagnostics.before.minimumSpacing);
});
