import test from 'node:test';
import assert from 'node:assert/strict';
import { line, polygon, point, empty, subtract, union, offsetLine, surfaceBand } from '../src/city/semantics/geometry.js';
import { validateSurface, exposedTail, redundantBranch } from '../src/city/semantics/road-surface.js';
import { refineRoadNetwork } from '../src/city/semantics/road-refinement.js';
import { planExpandedStreets, finalizeExpandedStreets } from '../src/city/semantics/expanded-streets.js';

const bounds=polygon([[0,0],[100,0],[100,100],[0,100]]);
test('closed street has no terminal wedge in either winding or its offset lanes',()=>{
  const coords=Array.from({length:48},(_,i)=>[50+25*Math.cos(i*Math.PI/24),50+25*Math.sin(i*Math.PI/24)]);
  for(const pts of [coords,[...coords].reverse()]){
    const shape=line([...pts,pts[0]]),pavement=surfaceBand(shape,-4,4);
    const check=validateSurface([{shape,pavement,left:-4,right:4,width:8,id:'ring'}],pavement,bounds);
    assert.equal(check.loops.length,1);
    assert.equal(check.seamFailures,0);
    assert.equal(check.terminals.length,0);
    assert.equal(pavement.getNumInteriorRing(),1);
    assert(offsetLine(shape,2).isClosed());
    assert(surfaceBand(shape,1,3).covers(point(offsetLine(shape,2).getCoordinates().map(({x,y})=>[x,y])[0])));
    assert.equal(validateSurface([{shape,pavement,left:-4,right:4,width:8}],subtract(pavement,point(pts[0]).buffer(.8)),bounds).seamFailures,1);
  }
});

test('a sharp turn keeps its inner clearance and has bounded outside reach',()=>{
  const route=line([[10,50],[60,50],[22,70]]);
  const ground=surfaceBand(route,-4,4);
  assert(ground.isValid());
  assert(ground.covers(point([60,50]).buffer(3.6)));
  assert(ground.getEnvelopeInternal().getMaxX()<=64.001);
});

test('a variable width lane transition shares its whole cross section',()=>{
  const a=surfaceBand(line([[10,50],[40,50]]),-3,5);
  const b=surfaceBand(line([[40,50],[80,50]]),-3,3);
  assert(union([a,b]).covers(line([[39,52.9],[41,52.9]])));
  assert(!b.covers(point([42,54])));
});

test('only the exposed part of a terminal counts against the frontage limit',()=>{
  const main=line([[10,50],[90,50]]);
  const under=surfaceBand(main,-7,7);
  assert.equal(exposedTail(line([[50,50],[50,60]]),[under]),3);
  const roads={main:[main],minor:[line([[50,5],[50,50],[50,60]])]};
  const result=refineRoadNetwork(roads,{surfaceIntegrity:true,bounds,water:empty,protectedGround:empty,widths:new Map([[main,14]])});
  assert.equal(result.streets.minor[0].getLength(),45);
  assert.equal(result.diagnostics.before.components,result.diagnostics.after.components);
});

test('a small fork can be redundant while an actual island is retained',()=>{
  const parent=line([[5,50],[95,50]]);
  assert(redundantBranch(line([[25,50],[35,53],[45,50]]),parent,6));
  assert(!redundantBranch(line([[25,50],[35,60],[45,50]]),parent,6));
});

test('compound cores exclude paint and parking on the internal connector',()=>{
  const streets={major:[line([[5,50],[95,50]])],minor:[line([[45,5],[45,50]]),line([[51,50],[51,95]])]};
  const plan=planExpandedStreets(streets,bounds,empty,'test',{localParking:1,avenueParking:1},true,new Map(),{sourceShapes:new Map(),surfaceIntegrity:true});
  assert.equal(plan.junctions.length,1);
  const layout=finalizeExpandedStreets(plan,bounds,empty,plan.junctions,[],empty,union(plan.profiles.map(p=>p.pavement)),()=>14);
  assert(!layout.parkingGround.covers(point([48,50])));
  for(const part of layout.displayed.markings.center.coordinates)assert(line(part).distance(point([48,50]))>3);
});
