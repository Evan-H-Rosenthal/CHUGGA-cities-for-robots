import assert from 'node:assert/strict';
import test from 'node:test';
import * as jstsModule from 'jsts';
import { planLargePark, tryParkBridge } from '../src/engine/parks/large-park-planner.js';
import { polygon, point, empty, union, intersection, subtract } from '../src/engine/geometry/geometry.js';
import { parkPathDefaults } from '../src/engine/parks/large-park-settings.js';
import { treeRecord, legacyPlazaTree } from '../src/engine/furnishings/tree-model.js';
import { createPedestrianStages } from '../src/engine/pipeline/stages/index.js';
import { createMapCheckpoints, defaults } from '../public/vendor/mapgenerator/engine.mjs';
import { expandedDefaults, streetGenerationSettings } from '../src/engine/roads/mapgenerator-profiles.js';

const jsts=jstsModule.default??jstsModule,reader=new jsts.io.GeoJSONReader();
const read=geometry=>reader.read(geometry);
const box=(a,b,c,d)=>polygon([[a,b],[c,b],[c,d],[a,d]]);
function fixture(shape,seed){const land=shape.buffer(2.4),pavement=subtract(land.buffer(8),land);return {id:'test-park',shape,land,pavement,seed};}

function validatePlan(result,input) {
  const {record,paths,restricted}=result;
  assert.deepEqual(record.validation.unconnectedEntrances,[]);
  assert.deepEqual(record.validation.unconnectedDestinations,[]);
  assert.equal(record.validation.overlaps,0);
  assert.equal(record.validation.outside,0);
  assert(input.shape.buffer(0.002).covers(paths));
  const decks=union(record.bridges.map(bridge=>read(bridge.geometry)));
  assert(subtract(intersection(paths,restricted),decks).getArea()<0.001);
  for(const f of record.facilities){assert(read(f.geometry).isValid());assert(input.shape.covers(read(f.geometry)));assert(f.interaction.robotAccessible);}
  for(let i=0;i<record.facilities.length;i++)for(let k=0;k<i;k++)assert(intersection(read(record.facilities[i].geometry),read(record.facilities[k].geometry)).getArea()<0.001);
  for(const path of record.paths)assert(read(path.geometry).isValid());
  const graph=record.graph,neighbors=new Map(graph.nodes.map(node=>[node.id,[]]));
  for(const edge of graph.edges){neighbors.get(edge.from).push(edge.to);neighbors.get(edge.to).push(edge.from);assert(paths.buffer(0.003).covers(read(edge.geometry)));}
  if(graph.nodes.length){const seen=new Set([graph.nodes[0].id]),pending=[graph.nodes[0].id];while(pending.length)for(const id of neighbors.get(pending.shift()))if(!seen.has(id)){seen.add(id);pending.push(id);}assert.equal(seen.size,graph.nodes.length);}
  const clearance=read(record.robotCenterSurface);
  for(const gate of record.entrances)assert(clearance.covers(point(gate.pathProbe)));
  assert(record.statistics.lawnArea>0);
  return record;
}

test('large parks plan coherent facilities, multiple gate routes, metric promenade and connected destinations deterministically',()=>{
  const input={...fixture(box(12,12,148,118),'42'),id:'synthetic'},first=planLargePark(input),record=validatePlan(first,input);
  assert(record.entrances.length>=3);assert(record.facilities.length>=4);
  assert(record.statistics.pathLengths.promenade>12&&record.statistics.pathLengths.primary>0&&record.statistics.pathLengths.connector>0);
  assert(record.statistics.largestLawn>record.statistics.lawnArea*0.2);
  assert(record.facilities.some(f=>f.category==='court')&&record.facilities.some(f=>f.category==='water'));
  assert.deepEqual(planLargePark(input).record,record);
});

test('irregular park portions retain connected access and use bounded site programs',()=>{
  const shape=polygon([[0,0],[95,0],[95,30],[46,30],[46,86],[0,86]],[[[10,10],[24,10],[24,23],[10,23]]]);
  const input=fixture(shape,'9876'),record=validatePlan(planLargePark(input),input);
  assert(record.entrances.length>=2);
  assert(record.rejections.every(decision=>decision.attempts>=Object.values(decision.rejectionCounts).reduce((sum,count)=>sum+count,0)));
  const narrow=fixture(box(0,0,70,7),'100'),small=planLargePark(narrow).record;
  assert.equal(small.facilities.length,0);assert(small.omissions.length>0);
});

test('tree asset metadata keeps the canopy distinct from trunk collision and planting bed',()=>{
  const tree=treeRecord({position:[12,15],archetype:'park',variationSeed:'42:tree-1'});
  assert(tree.canopy.dimensions[0]>tree.trunkDiameter*10);assert.equal(tree.collision.radius,tree.trunkDiameter/2);
  assert.equal(tree.permanentRestriction,null);
  const legacy=legacyPlazaTree({center:[1,2],canopyDiameter:4.3,geometry:{type:'Polygon',coordinates:[]}},'x');
  assert.equal(legacy.canopy.dimensions[0],4.3);assert.equal(legacy.plantingBed.type,'Polygon');
});

test('a feasible pond bridge has an explicit metric deck and dry approaches; redundant or obstructed spans are rejected',()=>{
  const shape=box(0,0,70,70),pond=box(29,15,41,55),base={shape,pond,otherObstacles:empty,from:[10,35],to:[60,35],width:2.7,detour:110,id:'test-bridge'};
  const bridge=tryParkBridge(base);assert(bridge);
  assert.equal(bridge.record.level,'above-water');assert(pond.covers(read(bridge.record.geometry)));
  assert(bridge.record.landings.every(at=>!pond.intersects(point(at).buffer(1.35))));
  assert.equal(tryParkBridge({...base,detour:65}),null);
  assert.equal(tryParkBridge({...base,otherObstacles:box(45,30,50,40)}),null);
});

test('new street stage defers ordinary park paths and requires the independent park checkpoint',async()=>{
  const settings={...streetGenerationSettings({...defaults,width:500,height:500,radials:1},true),designRadialCenters:true,repairCircularRings:true,rebuildRadialGraph:true,upstreamCivicCenters:true};
  const session=await createMapCheckpoints('100',settings),city=await session.streets(settings);
  const options={metricStreets:true,expandedSettings:expandedDefaults,designedPlazas:true,composedPlazas:true,refinedUrban:true,activityPlazas:true,architecturalPlazas:true};
  const legacy=createPedestrianStages(city,options),newStages=createPedestrianStages(city,{...options,largeParkArchitecture:true});
  assert.deepEqual(newStages.preview().pavement,legacy.preview().pavement);
  assert.throws(()=>newStages.buildings(),/Large Parks checkpoint/);
  const parks=newStages.parks(undefined,parkPathDefaults);
  assert(parks.length>0);
  assert.deepEqual(newStages.parks(undefined,parkPathDefaults),parks);
});
