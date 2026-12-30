import {placeStreetFurniture} from '../src/engine/furnishings/furniture.js';
import {inspectMounts,comparePlans,markSignalAnomalies} from '../src/engine/roads/signal-inspection.js';
import {point,line,polygon} from '../src/engine/geometry/geometry.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { planSignals } from '../src/engine/roads/signal-plan.js';

function approach(id,outward,positions) {
  return {id,outward,left:-3,right:3,incoming:positions.map((at,i)=>({
    id:id+'-in'+i,index:i+1,laneId:'road-'+id+i,at,permittedTurns:i?['left']:['left','through']
  }))};
}

function trial(approaches,centers,crossings=[],extra={},visible=()=>true) {
  const junctions=[{id:1,at:[0,0],approaches,...extra}];
  const used=[];
  const {signalPlan}=planSignals(junctions,crossings,{
    sites:(at,r)=>centers.filter(c=>Math.hypot(c[0]-at[0],c[1]-at[1])<=r).map(center=>({center})),
    install:({center})=>{
      if(used.includes(center))return;
      used.push(center);
      return {center,id:used.length};
    },visible
  });
  return {...signalPlan,junctions};
}

const west=approach('west',[-1,0],[[-8,-1],[-8,1.7],[-8,5]]);
const east=approach('east',[1,0],[]);
const north=approach('north',[0,-1],[[1,-8]]);
const south=approach('south',[0,1],[[-1,8]]);
const corners=[[5,-4],[-5,4],[4,5],[-4,-5]];

test('one-way through, unequal offsets and turn pocket keep separate heads on the opposite arm',()=>{
  const plan=trial([west,east],corners);
  const [post]=plan.posts;
  assert.equal(plan.posts.length,1);
  assert.deepEqual(post.armDirection,[0,1]);
  assert.deepEqual(post.heads.map(h=>h.at),[[5,-1],[5,1.7000000000000002],[5,5]]);
  assert.deepEqual(post.heads.map(h=>h.laneIds),[['west-in0'],['west-in1'],['west-in2']]);
  assert.equal(post.reach,9.3);
  assert.ok(post.heads.every(h=>h.facing[0]===-1));
});

test('four-way and T layouts are stable, including a short stem',()=>{
  const legs=[approach('w',[-1,0],[[-8,-1]]),approach('e',[1,0],[[8,1]]),north,{...south,short:true}];
  for(const group of [legs,legs.slice(1)]){
    const result=trial(group,corners);
    assert.deepEqual(result,trial(group,corners));
    assert.equal(result.posts.length,group.length);
    assert.deepEqual(result.diagnostics,[]);
    for (const post of result.posts){
      const [x,y]=post.heads[0].facing;
      assert.ok(post.pole[0]*x+post.pole[1]*y<0);
      assert.ok(Math.abs(x*post.armDirection[0]+y*post.armDirection[1])<1e-8);
    }
  }
});

test('compound envelope excludes internal and near-side equipment, skew follows local tangent',()=>{
  const envelope={coordinates:[[[0,0],[6,0],[6,2],[0,0]]]};
  const result=trial([west],[[5,-4],[-8,-4]],[],{envelope});
  assert.equal(result.posts.length,0);
  assert.deepEqual(result.diagnostics[0].laneIds,west.incoming.map(l=>l.id));
  const skew=approach('oblique',[-.6,-.8],[[-6,-8]]);
  const [arm]=trial([skew],[[7,1]]).posts;
  assert.ok(Math.abs(arm.armDirection[0]*.6+arm.armDirection[1]*.8)<1e-6);
});

const crossing={id:3,center:[0,0],ends:[{curb:[-4,0],probe:[-5,0]},{curb:[4,0],probe:[5,0]}]};
test('isolated crossing requires both local landings and opposite eye targets',()=>{
  const result=trial([],[[4,1],[-4,1]],[crossing]);
  assert.equal(result.posts.length,2);
  for(const p of result.posts){
    assert.ok(!p.arm && !p.heads);
    const [h]=p.pedestrianHeads;
    assert.equal(h.eyeHeight,.64);
    assert.ok(h.facing[0]*p.pole[0]<0);
    assert.equal(h.target[0],-Math.sign(p.pole[0])*5);
  }
  const missing=trial([],[[4,1]],[crossing]);
  assert.deepEqual(missing.diagnostics.map(d=>d.endIndex),[0]);
  assert.equal(trial([],[[4,1]],[crossing],{},()=>false).diagnostics.length,2);
});

test('two displays share a vehicle corner and ambiguous crossings remain explicit',()=>{
  const a={id:4,ends:[{curb:[4,-4],probe:[5,-4]},{curb:[-4,-4],probe:[-5,-4]}]};
  const b={id:5,ends:[{curb:[5,-3],probe:[5,-4]},{curb:[5,4],probe:[5,5]}]};
  const result=trial([west],corners,[a,b,{...a,id:6,kind:'scramble'}]);
  assert.equal(result.posts[0].pedestrianHeads.length,2);
  assert.equal(result.diagnostics[0].crossingId,6);
  assert.ok(result.posts.every(p=>p.pedestrianHeads.length<=2));
});

test('inspect after later placements, distinguish support moves from changed targets',()=>{
  const trialA=trial([],[[4,1],[-4,1]],[crossing]);
  const trialB=trial([],[[4,1.25],[-4,1]],[crossing]);
  assert.deepEqual(inspectMounts(trialA),[]);
  const obstacle={kind:'tree',id:123,shape:point([0,.5]).buffer(.7)};
  assert.equal(inspectMounts(trialA,[],[obstacle]).length,2);
  assert.deepEqual(comparePlans(trialA,trialA),[]);
  assert.equal(comparePlans(trialA,trialB)[0].reason,'different-support');
  trialB.posts[0].pedestrianHeads[0].curb=[8,8];
  assert.ok(comparePlans(trialA,trialB).some(item=>item.reason==='input-or-coverage'));
});

test('empty, one ended and multi-ended cases are reported explicitly',()=>{
  const result=trial([],[],[0,1,3].map(n=>({id:n,center:[2,2],ends:Array(n).fill(crossing.ends[0])})));
  assert.deepEqual(result.diagnostics.map(d=>d.endCount),[0,1,3]);
  assert.deepEqual(result.posts,[]);
});

test('interior arm intersection chooses a later safe curb without losing heads',()=>{
  const near=trial([west,north],[[5,-4],[7,5],[7,6]]);
  assert.equal(near.posts.length,2);
  assert.equal(near.posts.flatMap(p=>p.heads).length,4);
  assert.deepEqual(near.posts[1].pole,[7,6]);
  assert.deepEqual(inspectMounts(near),[]);
  const blocked=trial([west,north],[[5,-4],[7,5]]);
  assert.equal(blocked.diagnostics.length,1);
  assert.equal(blocked.posts.length,1);
});

test('failed coarse search retries detailed sites and exposes demand-derived coverage',()=>{
  const traffic=[{id:1,at:[0,0],approaches:[west]}];
  const calls=[];
  const result=planSignals(traffic,[],{
    sites:(at,r,detailed)=>{calls.push(Boolean(detailed));return detailed?[{center:[5,-4]}]:[];},
    install:({center})=>({id:1,center}),visible:()=>true
  }).signalPlan;
  assert.deepEqual(calls,[false,true]);
  assert.deepEqual(result.coverage,{
    vehicleLanes:3,assignedVehicleLanes:3,crossingEnds:0,assignedCrossingEnds:0,complete:true
  });
  const missing=trial([west],[]);
  assert.equal(missing.coverage.complete,false);
  assert.equal(missing.coverage.vehicleLanes,3);
  assert.equal(missing.coverage.assignedVehicleLanes,0);
});

test('real curb search finds a valid deeper setback after the 0.30 m site fails',()=>{
  const sidewalk=polygon([[-10,-3.72],[10,-3.72],[10,-1.70],[-10,-1.70],[-10,-3.72]]);
  const traffic=[{id:1,at:[0,0],approaches:[
    approach('incoming',[-1,0],[[-8,-2.2]])
  ]}];
  const placed=placeStreetFurniture({
    seed:'setback',sidewalks:sidewalk,curbs:[line([[-10,-4],[10,-4]])],
    junctions:[],widthAt:()=>8,crossings:[],buildings:[],entrances:[],bridges:[],
    signalNetwork:{traffic},signalsOnly:true
  });
  assert.equal(placed.signalPlan.coverage.complete,true);
  assert.equal(placed.items.length,1);
  assert.ok(placed.items[0].center[1]>-3.70);
  assert.ok(sidewalk.covers(placed.items[0].shape));
  assert.ok(sidewalk.covers(placed.items[0].bypass));
});

test('anomalous sites retain demand and flag physical supports independently',()=>{
  const missing=trial([west],[]);
  const anomaly=missing.anomalies[0];
  assert.equal(anomaly.status,'anomalous');
  assert.equal(anomaly.physicalSupport,false);
  assert.deepEqual(anomaly.laneIds,west.incoming.map(l=>l.id));
  const placed=trial([west],corners);
  placed.diagnostics.push({reason:'sightline-review',at:placed.posts[0].pole,poleId:placed.posts[0].poleId});
  markSignalAnomalies(placed);
  assert.equal(placed.posts[0].status,'anomalous');
  assert.equal(placed.anomalies[0].physicalSupport,true);
  assert.equal(placed.anomalies.length,1);
  markSignalAnomalies(placed);
  assert.equal(placed.anomalies.length,1);
});
