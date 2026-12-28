import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanArea, empty, intersection, line, point, polygon, polygons, subtract, union } from '../../src/engine/geometry/geometry.js';
import { canopyFootprint } from '../../src/engine/furnishings/tree-model.js';
import { planMiniParks, describeMiniPark, openCellsFrontage } from '../../src/engine/parks/mini-park-planner.js';

const rectangular=(x,y,w,h)=>polygon([[x,y],[x+w,y],[x+w,y+h],[x,y+h]]);
const shape=polygon([[0,0],[35,0],[37,30],[0,32]]);
const options={sidewalk:subtract(shape.buffer(4),shape),road:empty,streetLines:{}};

for(const [seed,algorithm] of [['42','ProbableTrain Modified'],['100','Cells'],['13','ParkManager']]){
  test(algorithm+' produces deterministic, connected layouts with metric tree trunks',()=>{
    const [park]=planMiniParks(shape,{...options,seed});
    const [repeat]=planMiniParks(shape,{...options,seed});
    assert.equal(park.site.style,algorithm);
    assert.deepEqual(describeMiniPark(park,true),describeMiniPark(repeat,true));
    assert(park.gates.length>=2&&park.gates.length<=4);
    const obstacles=union([...park.items.map(item=>item.occupiedShape??item.shape),...park.facilities.map(f=>f.restricted)]);
    const navigation=polygons(cleanArea(subtract(park.pathSurface,obstacles)).buffer(-.59));
    assert(navigation.some(p=>[...park.gates.map(g=>g.pathProbe),...park.destinations.map(d=>d.at)].every(at=>p.buffer(.025).covers(point(at)))));
    for(const item of park.items.filter(i=>i.kind==='tree')){
      assert(item.tree.trunkDiameter>0&&item.tree.canopy.dimensions[0]>item.tree.trunkDiameter);
      assert(intersection(item.shape,park.pathSurface).getArea()<.001);
    }
    if(algorithm==='Cells'){
      assert(park.cellData.contacts.length>=2);
      for(const gate of park.gates)assert(park.cellData.contacts.some(at=>Math.hypot(at[0]-gate.threshold[0],at[1]-gate.threshold[1])<.12));
      for(const kind of ['restaurant','playground','foodCourt'])assert(park.facilities.filter(f=>f.kind===kind).length<=1);
    }
    if(algorithm==='ParkManager')assert(park.facilities.every(f=>f.kind==='water'));
    if(algorithm==='ProbableTrain Modified'){assert(!park.plaza.isEmpty()&&park.items.some(i=>['sculpture','fountain'].includes(i.kind)));assert(park.items.filter(i=>i.kind==='tree').every(i=>!canopyFootprint(i.tree).intersects(park.plaza)));}
  });
}

test('opposite parks share a style but keep independent geometry',()=>{
  const a=rectangular(0,0,24,28),b=rectangular(38,1,27,26),reserve=union([a,b]);
  const road=rectangular(28,-10,6,50);
  const [p,q]=planMiniParks(reserve,{seed:'opposite',sidewalk:subtract(union([a.buffer(4),b.buffer(4)]),reserve),road,streetLines:{minor:[line([[31,-10],[31,40]])]},crossings:[{id:1,ends:[{probe:[27,14]},{probe:[35,14]}]}]});
  assert.equal(p.site.group,q.site.group);
  assert.equal(p.site.style,q.site.style);
  assert(p.site.neighbors.includes(q.site.id));
  assert(p.site.pairedCrossings.has(1)&&q.site.pairedCrossings.has(1));
  assert.notDeepEqual(describeMiniPark(p).paths,describeMiniPark(q).paths);
});
test('park style weights constrain eligible selection',()=>{
  const [park]=planMiniParks(shape,{...options,seed:'42',parkProbabilities:{ParkManager:100,'ProbableTrain Modified':0,Cells:0}});
  assert.equal(park.site.style,'ParkManager');
  assert(park.vegetation.coverage>=0&&park.vegetation.coverage<=1);
});
test('open Cells paving connects across the sidewalk seam along its full frontage',()=>{
  const paved=rectangular(0,0,20,12),sidewalk=rectangular(-3,0,2.98,12);
  const links=openCellsFrontage([{cellData:{},pathSurface:paved}],sidewalk);
  const clear=union([paved,sidewalk,links]).buffer(-.6);
  assert(clear.covers(line([[-1.5,6],[3,6]])));
  assert(clear.covers(line([[-1.5,2],[3,2]])));
  assert(openCellsFrontage([{pathSurface:paved}],sidewalk).isEmpty());
});
