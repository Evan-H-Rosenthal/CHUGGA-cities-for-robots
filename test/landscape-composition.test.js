import assert from 'node:assert/strict';
import test from 'node:test';
import { polygon, point, intersection, subtract, readGeometry as read } from '../src/city/semantics/geometry.js';
import { planLandscapeComposition } from '../src/city/semantics/landscape-composition-planner.js';

function plan(shape,seed){const land=shape.buffer(2.4);return planLandscapeComposition({id:'synthetic',shape,land,pavement:subtract(land.buffer(8),land),seed});}
function validate(result){
  const {record,shape,paths,restricted}=result,canopy=read(record.landscape.canopyMass),lawn=read(record.landscape.openLawn);
  assert(canopy.isValid()&&lawn.isValid());
  assert(shape.buffer(0.003).covers(canopy));
  assert(intersection(canopy,lawn).getArea()<0.01);
  assert(intersection(paths,restricted).getArea()<0.005);
  assert.deepEqual(record.validation.unconnectedEntrances,[]);
  assert.deepEqual(record.validation.unconnectedDestinations,[]);
  assert.equal(record.validation.graphComponents,1);
  assert.equal(record.validation.uncoveredGraphEdges,0);
  assert(record.composition.candidates.some(c=>c.accepted));
  for(const f of record.facilities)assert(f.interaction.robotAccessible);
  for(const g of record.entrances)assert(read(record.robotCenterSurface).covers(point(g.pathProbe)));
  for(const c of record.activityCenters)assert(c.facilityIds.every(id=>record.facilities.some(f=>f.id===id&&f.clusterId===c.id)));
  assert.equal(record.layoutDiagnostics.constantOffsetLoops,0);
}
test('complete landscape-first compositions replay and preserve clearance, canopy and open lawn',()=>{
  const shape=polygon([[0,0],[140,0],[140,110],[0,110]]),first=plan(shape,'302');
  validate(first);assert.deepEqual(plan(shape,'302').record,first.record);
  assert(first.record.composition.candidates.length>=2);
  assert(first.record.layoutDiagnostics.canopyArea>1000);
});
test('compact triangular park retains a landscape without mandatory loops or facilities',()=>{
  const first=plan(polygon([[0,0],[95,0],[30,60]]),'901');
  validate(first);assert(['compact-green','woodland-ramble'].includes(first.record.concept));
  assert.equal(first.record.loops.length,0);
  assert(first.record.layoutDiagnostics.openLawnArea>500);
});
