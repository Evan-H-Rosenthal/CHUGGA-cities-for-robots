import {placeStreetFurniture} from '../src/engine/furnishings/furniture.js';
import {inspectMounts,comparePlans,markSignalAnomalies,explainSignalDiagnostics} from '../src/engine/roads/signal-inspection.js';
import {groupSignalAnomalies,selectSignalAnomaly} from '../src/engine/roads/signal-markers.js';
import {point,line,polygon} from '../src/engine/geometry/geometry.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { planSignals,cornerSites,pedestrianSignalTargets,compareSignalDemand } from '../src/engine/roads/signal-plan.js';
import {layOutPedestrianSignals} from '../src/engine/roads/pedestrian-signal-layout.js';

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
    probe:({center},extra)=>used.includes(center)||extra.some(p=>p.center===center)?undefined:{center},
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

const demandScramble={id:20,kind:'scramble',ends:[
  {curb:[-2,-2],probe:[-3,-3]},{curb:[2,-2],probe:[3,-3]},
  {curb:[2,2],probe:[3,3]},{curb:[-2,2],probe:[-3,3]}
]};
const directionPairs=targets=>targets.map(t=>[t.endIndex,t.targetEndIndex,t.direction]);

test('pedestrian demand emits both ordinary directions and twelve ordered scramble faces',()=>{
  const ordinary={id:10,ends:[{curb:[0,0],probe:[-1,0]},{curb:[8,0],probe:[9,0]}]};
  const input=[ordinary,demandScramble],snapshot=structuredClone(input);
  const {targets,diagnostics}=pedestrianSignalTargets(input);
  assert.deepEqual(diagnostics,[]);
  assert.deepEqual(directionPairs(targets),[
    [0,1,'ordinary'],[1,0,'ordinary'],
    [0,1,'lateral'],[0,3,'lateral'],[0,2,'diagonal'],
    [1,2,'lateral'],[1,0,'lateral'],[1,3,'diagonal'],
    [2,3,'lateral'],[2,1,'lateral'],[2,0,'diagonal'],
    [3,0,'lateral'],[3,2,'lateral'],[3,1,'diagonal']
  ]);
  assert.deepEqual(targets[0],{crossingId:10,endIndex:0,targetEndIndex:1,direction:'ordinary',
    curb:[0,0],waiting:[-1,0],target:[9,0]});
  assert.deepEqual(targets[4].target,[3,3]);
  assert.deepEqual(input,snapshot);
});

test('pedestrian demand follows either cyclic winding and keeps divided segments separate',()=>{
  const reverse={...demandScramble,ends:[...demandScramble.ends].reverse()};
  const forward=pedestrianSignalTargets([demandScramble]).targets;
  const backward=pedestrianSignalTargets([reverse]).targets;
  const physical=ts=>ts.map(t=>[t.curb.join(','),t.target.join(','),t.direction].join('/')).sort();
  assert.deepEqual(physical(backward),physical(forward));
  const divided=[
    {id:31,ends:[{curb:[0,0],probe:[-1,0]},{curb:[4,0],probe:[3.8,0]}]},
    {id:32,ends:[{curb:[6,0],probe:[6.2,0]},{curb:[10,0],probe:[11,0]}]}
  ];
  assert.deepEqual(pedestrianSignalTargets(divided).targets.map(t=>[t.crossingId,t.endIndex,t.targetEndIndex]),
    [[31,0,1],[31,1,0],[32,0,1],[32,1,0]]);
  const concave={id:33,kind:'scramble',ends:[[0,0],[4,0],[1,1],[0,4]]
    .map(curb=>({curb,probe:curb.map(v=>v*2)}))};
  assert.equal(pedestrianSignalTargets([concave]).targets.length,12);
});

test('malformed crossing demand is diagnosed without inventing directions',()=>{
  const ring=demandScramble.ends;
  const cases=[
    {id:1,ends:[{curb:[0,0]}]},
    {id:2,ends:[{curb:[0,0],probe:[-1,0]},{curb:[5,0]}]},
    {id:3,ends:[ring[0],ring[0]]},
    {id:4,kind:'scramble',ends:[ring[0],ring[2],ring[1],ring[3]]},
    {id:5,kind:'scramble',ends:ring.slice(0,3)},
    {id:6,ends:ring},
    {id:7,kind:'scramble',ends:[ring[0],ring[1],ring[2],{curb:[0,2],probe:[NaN,3]}]},
    {id:8}
  ];
  const result=pedestrianSignalTargets(cases);
  assert.deepEqual(result.targets,[]);
  assert.deepEqual(result.diagnostics.map(d=>[d.crossingId,d.detail]),[
    [1,'unsupported-end-count'],[2,'missing-probe'],[3,'coincident-ends'],
    [4,'malformed-scramble-ring'],[5,'scramble-end-count'],[6,'unsupported-end-count'],
    [7,'invalid-probe'],[8,'unsupported-end-count']
  ]);
  const legacy=trial([],[],[cases[1]]);
  assert.equal(legacy.diagnostics[0].detail,'missing-probe');
});

test('demand comparison separates junction lanes and reports duplicate directional assignments',()=>{
  const junctions=[
    {id:1,approaches:[{id:'a',incoming:[{id:'lane',type:'travel'},{id:'turn',type:'turn'},
      {id:'park',type:'parking'},{id:'link',type:'connector'}],outgoing:[{id:'out'}]}]},
    {id:2,approaches:[{id:'b',incoming:[{id:'lane',type:'travel'}],outgoing:[]}]}
  ];
  const crossing={id:10,ends:[{curb:[0,0],probe:[-1,0]},{curb:[8,0],probe:[9,0]}]};
  const posts=[
    {approachId:'a',heads:[{laneIds:['lane','lane','out']}],
      pedestrianHeads:[{crossingId:10,endIndex:0,targetEndIndex:1},{crossingId:10,endIndex:0,targetEndIndex:1}]},
    {approachId:'b',heads:[{laneIds:['lane']}],pedestrianHeads:[{crossingId:10,endIndex:1,targetEndIndex:1}]}
  ];
  const result=compareSignalDemand(junctions,[crossing],posts);
  assert.deepEqual(result.vehicles.required,['1:lane','1:turn','2:lane']);
  assert.deepEqual(result.vehicles.missing,['1:turn']);
  assert.deepEqual(result.vehicles.unexpected,['1:out']);
  assert.deepEqual(result.vehicles.duplicates,[{key:'1:lane',count:2}]);
  assert.deepEqual(result.pedestrians.required,['10:0:1','10:1:0']);
  assert.deepEqual(result.pedestrians.missing,['10:1:0']);
  assert.deepEqual(result.pedestrians.unexpected,['10:1:1']);
  assert.deepEqual(result.pedestrians.duplicates,[{key:'10:0:1',count:2}]);
});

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
  assert.deepEqual(trial([],[[4,1],[-4,1]],[crossing],{},()=>false).diagnostics,[]);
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
    install:({center})=>({id:1,center}),probe:({center})=>({center}),visible:()=>true
  }).signalPlan;
  assert.deepEqual(calls,[false,true]);
  assert.deepEqual(result.coverage,{
    requiredDirections:0,assignedDirections:0,unservedDirections:[],supportsByRole:{vehicle:1},vehicleLanes:3,assignedVehicleLanes:3,crossingEnds:0,assignedCrossingEnds:0,complete:true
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

test('diagnostics resolve exact junctions and keep isolated crossings separate',()=>{
  const junction={id:135,at:[0,0],approaches:[west]};
  const linked={...crossing,id:4,junction:[.0005,0]};
  const isolated={...crossing,id:5,junction:[30,0]};
  const plan={posts:[],diagnostics:[
    {reason:'no-safe-far-side',junctionId:135,approachId:'west',laneIds:['west-in0'],at:[0,0]},
    {reason:'no-safe-landing',crossingId:4,endIndex:0,at:[-4,0]},
    {reason:'no-safe-landing',crossingId:5,endIndex:1,at:[4,0]}
  ]};
  explainSignalDiagnostics(plan,[junction],[linked,isolated]);
  assert.equal(plan.anomalies[0].context.junctionId,135);
  assert.deepEqual(plan.anomalies[0].context.lanePaths.map(l=>l.id),['west-in0']);
  assert.equal(plan.anomalies[1].context.junctionId,135);
  assert.equal(plan.anomalies[2].context.junctionId,undefined);
  assert.deepEqual(plan.anomalies[2].context.target,isolated.ends[0].probe);
  assert.equal(plan.anomalies[2].context.installed,false);
});

test('remove only fully served stale demands without an inspection warning',()=>{
  const placed=trial([west],corners,[crossing]);
  placed.posts.push({poleId:999,pole:[-4,1],pedestrianHeads:[{crossingId:3,endIndex:0}]});
  const junction=placed.junctions[0];
  const ids=west.incoming.map(l=>l.id);
  placed.diagnostics=[
    {reason:'no-safe-far-side',junctionId:1,approachId:'west',laneIds:ids,at:[0,0]},
    {reason:'no-safe-landing',crossingId:3,endIndex:0,at:[-4,0]},
    {reason:'sightline-review',crossingId:3,endIndex:0,at:[-4,0]}
  ];
  explainSignalDiagnostics(placed,[junction],[crossing]);
  assert.deepEqual(placed.diagnostics.map(d=>d.reason),['no-safe-landing','sightline-review']);
  assert.equal(placed.anomalies[0].context.installed,true);
  const vehicle=placed.posts.find(p=>p.heads?.some(h=>h.laneIds.includes(ids[0])));
  placed.diagnostics=[
    {reason:'no-safe-far-side',junctionId:1,approachId:'west',laneIds:ids,at:[0,0]},
    {reason:'arm-clearance-review',poleId:vehicle.poleId,at:vehicle.pole}
  ];
  explainSignalDiagnostics(placed,[junction],[crossing]);
  assert.equal(placed.diagnostics.length,2);
});

test('co-located markers group for display and retain individual selections',()=>{
  const plan={anomalies:[{id:'a',at:[0,0]},{id:'b',at:[.0005,0]},{id:'c',at:[3,0]}]};
  assert.deepEqual(groupSignalAnomalies(plan).map(g=>g.ids),[['a','b'],['c']]);
  assert.deepEqual(selectSignalAnomaly(plan,[.2,0]),{anomalyIds:['a','b']});
  assert.equal(selectSignalAnomaly(plan,[10,0]),null);
});

const cornerA={id:21,junction:[0,0],ends:[
  {curb:[0,0],probe:[-1,0]},{curb:[10,0],probe:[11,0]}
]};
const cornerB={id:22,junction:[0,0],ends:[
  {curb:[0,0],probe:[0,-1]},{curb:[0,10],probe:[0,11]}
]};

test('shared corner uses an existing vehicle mast before a new post',()=>{
  const a={...cornerA,ends:[{curb:[4,-4],probe:[-1,-4]},{curb:[-8,-4],probe:[-9,-4]}]};
  const b={...cornerB,ends:[{curb:[5,-3],probe:[5,1]},{curb:[5,9],probe:[5,10]}]};
  const result=trial([west],[[5,-4]],[a,b]);
  assert.deepEqual(result.posts[0].pedestrianHeads.map(h=>h.crossingId),[21,22]);
  assert.equal(result.posts[0].role,'vehicle');
});

test('a visibility obstruction allows the nearest physically valid shared site',()=>{
  const centers=[[0,0],[-.5,-.5]];
  const result=trial([],centers,[cornerA,cornerB],{},(at,target)=>!(target[0]===0&&at[0]===0));
  const shared=result.posts.find(p=>p.pedestrianHeads.length===2);
  assert.ok(shared);
  assert.deepEqual(shared.pole,[0,0]);
});

test('blocked shared corner tries the next installation candidate',()=>{
  const used=[];
  const {signalPlan}=planSignals([],[cornerA,cornerB],{
    sites:()=>[{center:[0,0]},{center:[-.5,-.5]}],visible:()=>true,
    probe:({center})=>center[0]===0?undefined:{center},
    install:({center})=>{used.push(center);return center[0]===0?undefined:{id:1,center};}
  });
  assert.deepEqual(used,[[-.5,-.5]]);
  assert.equal(signalPlan.posts[0].pedestrianHeads.length,2);
});

test('opposing banks and a close wrong-facing mast cannot share',()=>{
  const a={...cornerA,ends:[{curb:[4,-4],probe:[9,-4]},{curb:[14,-4],probe:[15,-4]}]};
  const b={...cornerB,ends:[{curb:[5,-4],probe:[0,-4]},{curb:[-5,-4],probe:[-6,-4]}]};
  const result=trial([west],[[5,-4]],[a,b]);
  assert.ok(result.posts.every(p=>new Set(p.pedestrianHeads.map(h=>h.crossingId)).size===p.pedestrianHeads.length));
  assert.ok(result.posts[0].pedestrianHeads.every(h=>h.crossingId!==21));
});

test('a skew landing uses independent curb facing past the former aiming threshold',()=>{
  const traffic=[{id:1,at:[0,0],approaches:[west]}];
  const crossing={id:31,ends:[
    {curb:[5.1,-5.2],probe:[5.2,-5.2]},
    {curb:[8,-5.2],probe:[8.1,-5.2]}
  ]};
  const {signalPlan}=planSignals(traffic,[crossing],{
    sites:at=>at[0]===0?[{center:[5,-4]}]:[],
    install:({center})=>({id:1,center}),probe:({center})=>({center}),visible:()=>true
  });
  const head=signalPlan.pedestrianHeads.find(h=>h.crossingId===31&&h.endIndex===0);
  assert.deepEqual(head.facing,[1,0]);
  assert.deepEqual(head.at,[5.55,-4]);
});

test('offset intersections retain finite source edges and equal setbacks',()=>{
  const horizontal=line([[0,0],[4,0]]),vertical=line([[0,0],[0,4]]);
  const sites=cornerSites({curb:[0,0]},{curb:[0,0]},[{edge:horizontal},{edge:vertical}]);
  const chosen=sites.find(s=>Math.hypot(s.center[0]-.3,s.center[1]-.3)<1e-8);
  assert.ok(chosen);
  assert.equal(chosen.setback,.3);
  assert.ok(sites.every(s=>s.site[0]>=0&&s.site[0]<=4&&s.site[1]>=0&&s.site[1]<=4));
});

test('a compatible mast gets the single it can serve before a new base is committed',()=>{
  const posts=[{poleId:1,pole:[5,-4],role:'vehicle',pedestrianHeads:[]}];
  const targets=[
    {crossingId:41,endIndex:0,targetEndIndex:1,curb:[4,-4],target:[-1,-4]},
    {crossingId:42,endIndex:0,targetEndIndex:1,curb:[5,-5],target:[5,1]}
  ];
  const result=layOutPedestrianSignals({targets,posts,crossingById:new Map(),
    sites:()=>[{center:[5,-6]}],cornerSites:()=>[],probe:({center})=>({center}),
    install:({center})=>({id:2,center})});
  assert.equal(result.served.size,2);
  assert.deepEqual(posts.map(p=>p.pedestrianHeads.map(h=>h.crossingId)),[[41],[42]]);
});

test('shared curb search includes exact vertex setbacks on both finite edges',()=>{
  const edges=[line([[0,0],[4,0]]),line([[0,0],[0,4]])];
  const sites=cornerSites({curb:[0,0]},{curb:[0,0]},
    edges.map(edge=>({edge})));
  for(const edge of edges)assert.ok(sites.some(s=>s.edge===edge &&
    Math.hypot(...s.site)<1e-9 && Math.abs(Math.hypot(...s.center)-.19)<1e-9));
});

test('a proposed pedestrian base cannot block a vehicle sightline',()=>{
  const targets=[
    {crossingId:41,endIndex:0,curb:[4,-4],target:[-1,-4]},
    {crossingId:42,endIndex:0,curb:[5,-5],target:[5,-1]}
  ];
  const posts=[{poleId:1,pole:[10,-10],pedestrianHeads:[],
    heads:[{at:[4.5,-7],target:[4.5,-4]}]}];
  const result=layOutPedestrianSignals({targets,
    crossingById:new Map(targets.map(t=>[t.crossingId,{junction:[0,0]}])),posts,
    sites:()=>[{center:[4.5,-5.5]},{center:[5,-5.8]}],cornerSites:()=>[],
    visible:()=>true,probe:({center})=>({center}),install:({center})=>({id:2,center})});
  assert.equal(result.served.size,2);
  assert.deepEqual(posts[1].pole,[5,-5.8]);
});
function lampTrial(seed,depth=4,signalsOnly=false){
  const sidewalks=polygon([[-5,0],[5,0],[5,depth],[-5,depth],[-5,0]]);
  const c={id:91,junction:[0,-4],center:[0,-4],strip:line([[.6,0],[.6,-8]]).buffer(.05),
    ends:[{curb:[0,0],probe:[0,1]},{curb:[0,-8],probe:[0,-9]}]};
  return placeStreetFurniture({seed,sidewalks,curbs:[line([[-4,0],[4,0]])],junctions:[],
    widthAt:()=>8,crossings:[c],buildings:[],entrances:[],bridges:[],signalNetwork:{traffic:[]},signalsOnly});
}
test('scheduled lamp occupies one reserved site and retains its display and ID',()=>{
  const result=lampTrial('0'),[post]=result.signalPlan.posts;
  assert.equal(post.role,'streetlight');
  assert.equal(post.pedestrianHeads.length,1);
  assert.deepEqual(post.pedestrianHeads[0].target,[0,-9]);
  assert.equal(result.items.filter(i=>i.id===post.poleId).length,1);
  assert.equal(result.items[post.poleId-1].kind,'streetlight');
  assert.deepEqual(post.pole,lampTrial('0',4,true).items[0].center);
  assert.ok(result.items.slice(1).every(i=>!i.shape.intersects(result.items[0].bypass)));
});
test('a blocked lamp bypass retains the dedicated pedestrian display',()=>{
  const r=lampTrial('0',1.84);
  assert.equal(r.signalPlan.posts[0].role,'pedestrian');
  assert.equal(r.signalPlan.pedestrianHeads.length,1);
});
test('provisional furniture finalizes the pedestrian base without a lamp',()=>{
  const r=lampTrial('0',4,true);
  assert.deepEqual(r.items.map(i=>i.kind),['trafficLight']);
  assert.equal(r.signalPlan.posts[0].role,'pedestrian');
});
test('outgoing-only approach needs no assembly',()=>{
  assert.equal(trial([east],corners).posts.length,0);
});
test('scramble commits four stable three-face supports in either winding',()=>{
  for(const ends of [demandScramble.ends,[...demandScramble.ends].reverse()]){
    const centers=ends.map(e=>e.probe);
    const plan=trial([],centers,[{...demandScramble,ends}]);
    assert.equal(plan.posts.length,4);
    assert.equal(plan.pedestrianHeads.length,12);
    assert.equal(plan.coverage.assignedCrossingEnds,4);
    assert.equal(plan.coverage.complete,true);
    for(const post of plan.posts){
      assert.deepEqual(post.pedestrianHeads.map(h=>h.height),[2.2,2.98,3.76]);
      assert.ok(Math.abs(post.height-4.526)<1e-8);
      assert.equal(new Set(post.pedestrianHeads.map(h=>h.targetEndIndex)).size,3);
      for(const h of post.pedestrianHeads){
        assert.deepEqual(h.target,ends[h.targetEndIndex].probe);
        assert.ok(Math.abs(Math.hypot(h.at[0]-post.pole[0],h.at[1]-post.pole[1])-.55)<1e-8);
      }
    }
  }
});
test('a blocked scramble corner reports each unserved direction once',()=>{
  const r=trial([],demandScramble.ends.slice(1).map(e=>e.probe),[demandScramble]);
  assert.deepEqual(r.diagnostics.map(d=>d.targetEndIndex),[1,3,2]);
  assert.equal(r.posts.length,3);
});
test('fixed lamp takeover keeps three independent destinations on the same axis',()=>{
  const sidewalks=polygon([[-5,0],[5,0],[5,4],[-5,4],[-5,0]]);
  const c={id:92,kind:'scramble',junction:[4,-4],center:[4,-4],
    strip:line([[.6,0],[.6,-8]]).buffer(.05),
    ends:[[0,0],[0,-8],[8,-8],[8,0]].map((curb,i)=>({curb,probe:[[-1,1],[-1,-9],[9,-9],[9,1]][i]}))};
  const run=signalsOnly=>placeStreetFurniture({seed:'0',sidewalks,curbs:[line([[-4,0],[4,0]])],
    junctions:[],widthAt:()=>8,crossings:[c],buildings:[],entrances:[],bridges:[],
    signalNetwork:{traffic:[]},signalsOnly});
  const [base]=run(true).signalPlan.posts;
  const result=run(false),[lamp]=result.signalPlan.posts;
  assert.equal(lamp.role,'streetlight');
  assert.deepEqual(lamp.pedestrianHeads,base.pedestrianHeads);
  assert.deepEqual(lamp.pedestrianHeads.map(h=>h.targetEndIndex),[1,3,2]);
  assert.equal(result.items.filter(i=>i.id===lamp.poleId).length,1);
});
test('saved junction 263 candidate keeps the display despite the old visibility failure',()=>{
  // TASK-009 B2 handoff, crossing 919/0. The saved sample passed base,
  // bypass, walking center, landing, door and furniture checks.
  const c={id:919,ends:[
    {curb:[969.0566994058224,157.7381937504627],probe:[967.9067281950566,157.74633097418572]},
    {curb:[975.1565466977103,157.69503108549708],probe:[976.306517908476,157.68689386177405]}
  ]};
  const center=[968.8737800090203,158.73951312722195];
  const r=trial([],[center],[c],{},()=>false);
  assert.deepEqual(r.pedestrianHeads.map(h=>[h.crossingId,h.endIndex,h.targetEndIndex]),[[919,0,1]]);
  assert.deepEqual(r.diagnostics.map(d=>d.endIndex),[1]);
});
test('a blocked bypass rejects all three faces together and never registers a trial',()=>{
  let registered=0;
  const {signalPlan}=planSignals([],[demandScramble],{
    sites:at=>[{center:at}],probe:()=>undefined,install:()=>{registered++;},visible:()=>true
  });
  assert.equal(registered,0);
  assert.equal(signalPlan.diagnostics.length,12);
  assert.ok(signalPlan.diagnostics.every(d=>d.detail==='ground-or-bypass'));
});
test('directional counts and export preserve a missing scramble diagonal',()=>{
  const {targets}=pedestrianSignalTargets([demandScramble]);
  const available=targets.filter(t=>!(t.endIndex===0&&t.targetEndIndex===2));
  const posts=available.map((t,i)=>({poleId:i+1,pole:t.curb,role:'pedestrian',pedestrianHeads:[{...t,poleId:i+1,at:t.curb,facing:[1,0],height:2.2}]}));
  const comparison=compareSignalDemand([],[demandScramble],posts);
  assert.equal(comparison.pedestrians.assigned.length,11);
  assert.deepEqual(comparison.pedestrians.missing,['20:0:2']);
  const plan=explainSignalDiagnostics({version:2,posts,pedestrianHeads:posts.flatMap(p=>p.pedestrianHeads),
    diagnostics:[{reason:'no-safe-landing',crossingId:20,endIndex:0,targetEndIndex:2,at:targets[0].curb}],
    coverage:{vehicleLanes:0,assignedVehicleLanes:0,crossingEnds:4,assignedCrossingEnds:3}},[],[demandScramble]);
  assert.equal(plan.diagnostics.length,1);
  assert.equal(plan.diagnostics[0].context.installed,false);
  assert.deepEqual(plan.diagnostics[0].context.target,demandScramble.ends[2].probe);
  const roundtrip=JSON.parse(JSON.stringify(plan));
  assert.equal(roundtrip.pedestrianHeads.length,11);
  assert.equal(roundtrip.diagnostics[0].targetEndIndex,2);
  const previous={posts:[{poleId:1,pole:[0,0],pedestrianHeads:[{crossingId:1,endIndex:0,curb:[0,0]}]}]};
  assert.deepEqual(comparePlans(previous,JSON.parse(JSON.stringify(previous))),[]);
});
