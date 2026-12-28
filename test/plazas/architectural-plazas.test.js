import test from 'node:test';
import assert from 'node:assert/strict';
import * as jstsModule from 'jsts';
import { cleanArea, intersection, line, point, polygon, polygons, subtract, union, write } from '../../src/engine/geometry/geometry.js';
import { placeComposedPlazaFurniture } from '../../src/engine/plazas/composed-plaza-furniture.js';
import { writeFurniture } from '../../src/engine/furnishings/furniture.js';
import { scoreArchitecturalPlan } from '../../src/engine/plazas/architectural-plaza-planner.js';
const jsts=jstsModule.default??jstsModule;
const reader=new jsts.io.GeoJSONReader();
const read=g=>reader.read(g);
const box=(l,t,r,b)=>polygon([[l,t],[r,t],[r,b],[l,b]]);

function fixture(shape,seed='42',extraBuildings=[]){
  const bounds=shape.getEnvelopeInternal(), left=bounds.getMinX(),right=bounds.getMaxX(),top=bounds.getMinY(),bottom=bounds.getMaxY();
  const plaza={id:1,use:'plaza',shape,streetSidewalk:box(left,top-3,right,top)};
  const buildings=[{id:1,use:'residential',shape:box(left-6,top,left,bottom),doors:[]},
    {id:2,use:'residential',shape:box(left,bottom,right,bottom+6),doors:[]},...extraBuildings];
  return {seed,plazas:[plaza],plazaSurface:shape,pedestrian:union([shape,plaza.streetSidewalk]),buildings,
    curbs:[line([[left,top-3],[right,top-3]])],streetFurniture:[],architecturalPlazas:true,tracePlazas:true};
}

test('architectural rooms preserve irregular polygon area, holes, actual angled frontage and clear passages',()=>{
  const shapes=[
    box(0,3,30,20),
    polygon([[0,3],[32,3],[32,12],[13,12],[13,24],[0,24]]),
    polygon([[0,3],[25,3],[25,25],[17,25],[17,11],[8,11],[8,25],[0,25]]),
    polygon([[0,3],[23,3],[18,17],[4,17]]),
    subtract(box(0,3,30,25),box(10,10,19,18)),
    box(0,3,28,5.6),
  ];
  for(const [i,shape]of shapes.entries()){
    const input=fixture(shape,String(42+i));
    const result=placeComposedPlazaFurniture(input),design=result.designs[0],stats=result.stats[0],plan=design.architectural;
    assert(plan.rooms.length>0);
    const rooms=plan.rooms.map(room=>read(room.geometry));
    assert(Math.abs(union(rooms).getArea()-shape.getArea())<0.01);
    assert(Math.abs(rooms.reduce((sum,room)=>sum+room.getArea(),0)-shape.getArea())<0.01);
    assert(rooms.every(room=>shape.buffer(0.002).covers(room)));
    const occupied=union(result.items.map(item=>item.occupiedShape));
    assert(result.items.every(item=>shape.covers(item.occupiedShape)));
    assert(stats.coverage<=0.15&&stats.operatingCoverage<=0.22);
    for(const radius of [0.75,0.593])assert.equal(polygons(subtract(input.pedestrian,occupied).buffer(-radius)).length,
      polygons(input.pedestrian.buffer(-radius)).length);
    const installed=plan.rails.flatMap(rail=>rail.bays.filter(bay=>bay.installed));
    assert.equal(installed.length,stats.installedBays);
    assert(installed.every(bay=>bay.itemIds?.length&&design.modules.some(module=>module.id===bay.moduleId)));
    assert.equal(design.composition.score.total,stats.compositionScore);
    assert.equal(plan.mandatoryModules,design.modules.filter(module=>module.type==='vehicle-barrier').length);
    assert(design.modules.slice(0,plan.mandatoryModules).every(module=>module.type==='vehicle-barrier'));
    if(i===1)assert(plan.rooms.length>=2);
    if(i===4)assert.equal(plan.morphology,'perforated');
    if(i===5){assert(plan.rooms.every(room=>room.parti==='passage'));assert(result.items.every(item=>item.kind==='bollard'));}
    if(i===0||i===1)assert(result.items.filter(item=>item.kind!=='bollard').length>=4);
  }
});

test('actual non-orthogonal facade receives aligned bays without distorting the parcel',()=>{
  const shape=polygon([[0,3],[24,3],[7,24]]);
  const a=[24,3],b=[7,24],out=[21/Math.hypot(17,21),17/Math.hypot(17,21)];
  const wall=polygon([a,b,b.map((v,i)=>v+out[i]*6),a.map((v,i)=>v+out[i]*6)]);
  const input=fixture(shape,'angled',[{id:3,use:'residential',shape:wall,doors:[]}]);
  const result=placeComposedPlazaFurniture(input);
  const plan=result.designs[0].architectural;
  assert(plan.morphology==='tapered'||plan.morphology==='bent');
  assert(result.items.every(item=>shape.covers(item.shape)));
  assert(plan.rails.some(rail=>rail.role==='wall'&&rail.bays.some(bay=>bay.installed)));
  const repeated=placeComposedPlazaFurniture(input);
  assert.deepEqual(writeFurniture(result.items),writeFurniture(repeated.items));
  assert.deepEqual(result.designs,repeated.designs);
});

test('installed composition score loses usefulness and order when fixtures are removed or rotated',()=>{
  const room={id:1,parti:'court',area:150,shape:box(0,0,15,10)};
  const modules=[{railId:'r',bayId:'b1',railRole:'wall',expectedSites:[{kind:'bench',center:[3,1],tangent:[1,0]}],
    items:[{kind:'bench',center:[3,1],length:1.8,bearingRadians:0}]},
    {railId:'r',bayId:'b2',railRole:'wall',expectedSites:[{kind:'bench',center:[6,1],tangent:[1,0]}],
      items:[{kind:'bench',center:[6,1],length:1.8,bearingRadians:0}]}];
  const rails=[{roomId:1,length:10,pitch:3,bays:[{id:'b1',installed:true},{id:'b2',installed:true}]}];
  const voids=[{shape:box(3,3,12,7),target:30}];
  const score=scoreArchitecturalPlan([room],rails,voids,modules);
  const removed=scoreArchitecturalPlan([room],rails,voids,modules.slice(0,1));
  assert(removed.total<score.total&&removed.functional<score.functional&&removed.installedBays<score.installedBays);
  const rotated=structuredClone(modules);rotated[0].items[0].bearingRadians=Math.PI/2;
  assert(scoreArchitecturalPlan([room],rails,voids,rotated).architecturalOrder<score.architecturalOrder);
  const jittered=structuredClone(modules);jittered[1].items[0].center[0]+=0.5;
  assert(scoreArchitecturalPlan([room],rails,voids,jittered).architecturalOrder<score.architecturalOrder);
  const empty=scoreArchitecturalPlan([room],rails,voids,[]);
  assert(empty.total<=10&&empty.functional===0);
});


test('rare landmarks use a complete addressed ensemble and share the final validated composition', () => {
  const shape=box(0,3,32,24), plaza={id:1,use:'plaza',shape,streetSidewalk:box(0,0,32,3)};
  const input={seed:'16',plazas:[plaza],plazaSurface:shape,pedestrian:union([shape,plaza.streetSidewalk]),
    buildings:[{id:1,use:'office',shape:box(0,24,32,30),doors:[]}],curbs:[line([[0,0],[32,0]])],
    streetFurniture:[],architecturalPlazas:true,tracePlazas:true};
  const result=placeComposedPlazaFurniture(input),design=result.designs[0];
  assert.equal(design.architectural.anchors.length,1);
  const ensemble=design.modules.find(module=>module.type==='landmark-ensemble');
  const fixtures=result.items.filter(item=>ensemble.itemIds.includes(item.id));
  assert(fixtures.some(item=>item.kind==='sculpture'||item.kind==='fountain'));
  assert(fixtures.filter(item=>item.kind==='bench'||item.kind==='planter').length>=2);
  assert.equal(polygons(subtract(input.pedestrian,union(result.items.map(item=>item.occupiedShape))).buffer(-0.75)).length,
    polygons(input.pedestrian.buffer(-0.75)).length);
});
