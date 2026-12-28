import assert from 'node:assert/strict';
import test from 'node:test';
import { inflateSync } from 'node:zlib';
import { line, point, polygon, polygons, subtract, union, write } from '../../src/engine/geometry/geometry.js';
import { placeComposedPlazaFurniture } from '../../src/engine/plazas/composed-plaza-furniture.js';
import { allocatePlazaAmenities } from '../../src/engine/plazas/plaza-activity-program.js';
import { amenityDefaults, vendorVariants } from '../../src/engine/plazas/plaza-activity-settings.js';
import { architecturalOverlayPrimitives, ACTIVITY_OVERLAY_VERSION } from '../../src/viewer/plaza-architectural-overlay.js';
import { createPlazaDataset, ACTIVITY_PLAZA_SCHEMA } from '../../src/exporters/plazas/plaza-dataset.js';
import { createPlazaPdf } from '../../src/exporters/plazas/plaza-contact-sheets.js';
import { architecturalTraceRecords } from '../../src/exporters/plazas/plaza-export-validation.js';
import { writeFurniture } from '../../src/engine/furnishings/furniture.js';
import { robotDefaults } from '../../src/engine/pedestrian/robot.js';

const box=(l,t,r,b)=>polygon([[l,t],[r,t],[r,b],[l,b]]);
const goals=(...kinds)=>Object.fromEntries(Object.keys(amenityDefaults).map(key=>[key,kinds.includes(key)?100:0]));
function input(shape, settings, seed='42') {
  const bounds=shape.getEnvelopeInternal(), left=bounds.getMinX(),right=bounds.getMaxX(),top=bounds.getMinY(),bottom=bounds.getMaxY();
  const plaza={id:1,use:'plaza',shape,streetSidewalk:box(left,top-3,right,top)};
  return {seed,plazas:[plaza],plazaSurface:shape,pedestrian:union([shape,plaza.streetSidewalk]),
    buildings:[{id:1,use:'residential',shape:box(left,bottom,right,bottom+6),doors:[]}],curbs:[line([[left,top-3],[right,top-3]])],
    streetFurniture:[],architecturalPlazas:true,activityPlazas:true,tracePlazas:true,amenitySettings:settings};
}
function validate(result, fixture) {
  const shape=fixture.plazas[0].shape, design=result.designs[0], plan=design.architectural;
  assert(result.items.every(item=>shape.covers(item.occupiedShape)&&shape.covers(item.reservation)));
  assert(result.stats[0].coverage<=0.15&&result.stats[0].operatingCoverage<=0.22);
  for(let i=0;i<result.items.length;i++)for(let j=0;j<i;j++)assert(!result.items[i].reservation.intersects(result.items[j].reservation));
  const before=fixture.pedestrian, after=subtract(before,union(result.items.map(item=>item.occupiedShape)));
  for(const radius of [0.75,Math.hypot(robotDefaults.width,robotDefaults.length)/2+robotDefaults.margin]){
    const initial=polygons(before.buffer(-radius)),final=polygons(after.buffer(-radius));
    // The production validator ignores residual slivers below 0.01 m².
    assert.equal(initial.filter(part=>part.getArea()>0.01).length,final.filter(part=>part.getArea()>0.01).length);
    const terminals=plan.terminals.filter(terminal=>terminal.kind!=='amenity-approach');
    const indices=parts=>terminals.map(terminal=>parts.findIndex(part=>part.covers(point(terminal.at))));
    const pre=indices(initial),post=indices(final);
    for(let i=0;i<pre.length;i++)if(pre[i]>=0){
      assert(post[i]>=0);
      for(let j=0;j<i;j++)if(pre[j]===pre[i])assert.equal(post[i],post[j]);
    }
    for(const pad of plan.activity.pads.filter(pad=>pad.approach)){
      const component=final.find(part=>part.covers(point(pad.approach)));
      assert(component && pad.approachGeometry);
      assert(terminals.some(terminal=>terminal.kind==='portal'&&component.isWithinDistance(point(terminal.at),0.35)));
    }
  }
  for(const feature of [...plan.activity.pads,...plan.activity.patches,...plan.activity.supportingAmenities]){
    assert(feature.geometry&&feature.itemIds.length&&design.modules.some(module=>module.id===feature.moduleId));
    assert(feature.itemIds.every(id=>result.items.some(item=>item.id===id)));
    assert(architecturalOverlayPrimitives(design).some(primitive=>primitive.moduleId===feature.moduleId));
  }
  assert.equal(design.composition.score.total, result.stats[0].compositionScore);
  return plan;
}

test('residential square supports public table patches, a compact vendor and attachments with coherent geometry',async()=>{
  const fixture=input(box(0,3,40,27),goals('cart','social'));
  const result=placeComposedPlazaFurniture(fixture),plan=validate(result,fixture);
  const cart=result.items.find(item=>item.assetVariant==='cart');
  assert(cart&&cart.queueGeometry&&cart.accessArea);
  assert.equal(cart.length,vendorVariants.cart.length);assert.equal(cart.width,vendorVariants.cart.width);
  assert(result.items.some(item=>item.kind==='tableSet'&&item.chairCount>=2));
  assert(plan.activity.patches.length>0&&plan.activity.supportingAmenities.length>0);
  assert(plan.activity.pads.some(pad=>pad.kind==='cart'&&pad.approach));
  assert.equal(result.amenityAllocation.goals.cart.shortfall,0);
  const replay=placeComposedPlazaFurniture(fixture);
  assert.deepEqual(writeFurniture(replay.items),writeFurniture(result.items));
  assert.deepEqual(replay.designs,result.designs);
  const shape=fixture.plazas[0].shape;
  const surfaces={plaza:write(shape),pedestrian:write(fixture.plazas[0].streetSidewalk)};
  const after={surfaces:{...surfaces,plaza:write(subtract(shape,union(result.items.map(item=>item.occupiedShape))))},
    plazaCandidates:[{id:1,use:'plaza',geometry:write(shape),streetSidewalk:surfaces.pedestrian,robotAccessible:true}],plazaDesigns:result.designs,
    plazaFurnitureStats:result.stats,buildings:[],crossings:[],robot:{requiredClearanceMeters:1.19},connectivity:{robotComponents:[]}};
  const model={buildingPlans:[],crossingLinks:[],entrances:[],parking:[],bridges:[],exportFurniture:writeFurniture(result.items),
    plazaTrace:result.traces,geometry:{plazaDesigns:result.designs,plazaAmenityAllocation:result.amenityAllocation}};
  const dataset=createPlazaDataset({city:{seed:'42',width:60,height:40},before:{surfaces,curbs:[]},after,model,
    stageInputs:[{stage:6,architecturalPlazas:true,activityPlazas:true}],revision:'test'});
  assert.equal(dataset.metadata.schemaVersion,ACTIVITY_PLAZA_SCHEMA);
  assert.equal(dataset.metadata.visualDiagnostics.version,ACTIVITY_OVERLAY_VERSION);
  assert.deepEqual(dataset.metadata.amenityAllocation,result.amenityAllocation);
  assert.deepEqual(dataset.plazas[0].visualDiagnostics.primitives,architecturalTraceRecords(model)[0].visualDiagnostics.primitives);
  const bytes=Buffer.from(await (await createPlazaPdf(dataset)).arrayBuffer());
  const header=/<< \/Length (\d+) \/Filter \/FlateDecode >>\nstream\n/.exec(bytes.toString('latin1'));
  const start=header.index+header[0].length, commands=inflateSync(bytes.subarray(start,start+Number(header[1]))).toString();
  for(const style of ['amenityPad','socialPatch','supportingAmenity'])assert(commands.includes('/Overlay-'+style+' gs'));
  const corrupted=structuredClone(result.traces);
  corrupted[0].events.find(event=>event.type==='architectural-alternative'&&event.index===result.designs[0].composition.selected).activity.pads=[];
  assert.throws(()=>createPlazaDataset({city:{seed:'42',width:60,height:40},before:{surfaces,curbs:[]},after,model:{...model,plazaTrace:corrupted},
    stageInputs:[{stage:6,architecturalPlazas:true,activityPlazas:true}],revision:'test'}),/selected activity program differs/);
});

test('activity programs adapt to angled rooms and leave narrow passage space clear',()=>{
  const angled=input(polygon([[0,3],[28,3],[20,21],[5,23]]),goals('social'));
  const result=placeComposedPlazaFurniture(angled);validate(result,angled);
  assert(result.items.some(item=>item.kind==='tableSet'));
  const narrow=input(box(0,3,30,5.5),goals('social','kiosk','fountain'));
  const cleared=placeComposedPlazaFurniture(narrow),plan=validate(cleared,narrow);
  assert(plan.rooms.every(room=>room.parti==='passage'));
  assert(cleared.items.every(item=>item.kind==='bollard'));
  assert(cleared.amenityAllocation.goals.kiosk.shortfall===1);
});

test('city allocation is deterministic, excludes civic centers and reports capacity-limited soft goals',()=>{
  const plazas=[0,1,2].map(i=>({id:i,use:'plaza',shape:box(i*100,3,i*100+30,25),streetSidewalk:box(i*100,0,i*100+30,3),...(i===2&&{civicCenter:true})}));
  const first=allocatePlazaAmenities(plazas,'50',goals('cart','newsstand','kiosk','social'));
  const replay=allocatePlazaAmenities(plazas,'50',goals('cart','newsstand','kiosk','social'));
  assert.deepEqual(first,replay);
  assert(!first.assigned.has(2));
  assert.equal(first.goals.social.target,2);
  assert([...first.assigned.values()].every(requests=>requests.filter(kind=>kind!=='social').length<=1));
  assert(first.goals.cart.assigned.length<first.goals.cart.target||first.goals.newsstand.assigned.length<first.goals.newsstand.target);
});
