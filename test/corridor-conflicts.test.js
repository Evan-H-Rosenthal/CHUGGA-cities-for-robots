import test from 'node:test';
import assert from 'node:assert/strict';
import {line,point,write,surfaceBand} from '../src/city/semantics/geometry.js';
import {detectCorridors} from '../src/city/semantics/corridor-conflicts.js';
const road=(id,coords,left=-3,right=3)=>{
  const shape=line(coords);
  return {id,shape,left,right,pavement:surfaceBand(shape,left,right)};
};
const base=road('a',[[0,0],[100,0]]);
const junction=at=>({at,legs:[{route:0},{route:1}]});
test('parallel dip on equal road classes',()=>{
  const b=road('b',[[0,15],[40,5],[60,5],[100,15]]);
  assert(detectCorridors([base,b],[]).conflicts.some(c=>c.overlapArea>=20));
});
test('asymmetric lane edge overlaps without a centerline crossing',()=>{
  assert(detectCorridors([base,road('b',[[10,8],[35,8]],-6,3)],[]).counts.overlap);
  assert(detectCorridors([base,road('b',[[10,8],[35,8]])],[]).counts.clearance);
});
test('short triangular branch extends beyond both recognized throats',()=>{
  const b=road('b',[[20,0],[50,6],[80,0]]);
  assert(detectCorridors([base,b],[junction([20,0]),junction([80,0])]).counts.overlap);
});
test('recognized intersection, explicit merge and shared corridor are local exemptions',()=>{
  const b=road('b',[[50,-20],[50,20]]);
  assert(!detectCorridors([base,b],[junction([50,0])]).conflicts.length);
  for(const kind of ['merge','shared'])assert(!detectCorridors([base,road('b',[[30,2],[50,2]])],[],[{kind,roads:['a','b'],geometry:write(point([40,0]).buffer(18))}]).conflicts.length);
});
test('foldback on one road reports distinct chainages',()=>{
  const d=detectCorridors([road('loop',[[0,0],[60,0],[80,15],[60,4],[0,4]])],[]);
  assert(d.conflicts.some(c=>c.kind==='self'&&c.intervals[0][1]<c.intervals[1][0]));
});
import {repairCorridors} from '../src/city/semantics/corridor-repairs.js';
import {polygon,empty,readGeometry} from '../src/city/semantics/geometry.js';
const world={bounds:polygon([[-100,-100],[300,-100],[300,200],[-100,200]]),protectedArea:empty};
const street=(id,pts,kind='minor')=>({...road(id,pts),kind,width:6});

test('a local divergence is shifted without changing its ends or major road',()=>{
  const a=street('a',[[0,0],[200,0]],'major');
  const b=street('b',[[0,18],[60,18],[97,5],[103,5],[140,18],[200,18]]);
  const input=[a,b],before=detectCorridors(input,[]);
  const outcome=repairCorridors(input,before,world);
  assert.equal(outcome.repairs[0]?.method,'local-shift');
  assert.equal(outcome.roads[0].shape,a.shape);
  assert.equal(detectCorridors(outcome.roads,[]).conflicts.length,0);
  assert.deepEqual(outcome.repairs,repairCorridors(input,before,world).repairs);
});
test('preserve side access while eliminating a contained redundant two-ended link',()=>{
  const a=street('a',[[0,0],[100,0]],'major');
  const b=street('b',[[20,0],[35,4],[50,0]]);
  const report=detectCorridors([a,b],[]);
  assert.equal(repairCorridors([a,b],report,world).roads.length,1);
  const side=street('c',[[35,4],[35,40]]);
  assert.equal(repairCorridors([a,b,side],report,world).roads.length,3);
});
test('a perpendicular terminal inside pavement can become a graph junction',()=>{
  const a=street('a',[[0,0],[100,0]],'major'),b=street('b',[[50,50],[50,2]]);
  const result=repairCorridors([a,b],detectCorridors([a,b],[]),world);
  assert.equal(result.repairs[0]?.method,'terminal-junction');
  assert(result.roads[1].shape.intersects(a.shape));
});

test('exemptions stay at their declared stations and widths use facing sides',()=>{
  const b=road('b',[[10,2],[80,2]]);
  const result=detectCorridors([base,b],[],[{kind:'shared',roads:['a','b'],geometry:write(point([10,0]).buffer(14))}]);
  assert(result.conflicts.some(c=>c.kind==='overlap'&&c.intervals[0][0]>20));
  const asymmetric=road('b',[[10,8],[45,8]],-3,6);
  assert(!detectCorridors([base,asymmetric],[]).counts.overlap);
  assert(detectCorridors([base,asymmetric],[]).counts.clearance);
});
test('a genuine island, protected ground and the serialization seam remain intact',()=>{
  const major=street('host',[[5,50],[95,50]],'major');
  const branch=street('other',[[20,50],[38,66],[56,50]]);
  const input=[major,branch],before=detectCorridors(input,[junction([20,50]),junction([56,50])]);
  assert.equal(repairCorridors(input,before,world).roads.length,2);
  const ring=road('ring',[[10,10],[90,10],[90,90],[10,90],[10,10]]);
  assert.equal(detectCorridors([ring],[]).conflicts.length,0);
  const dip=street('minor',[[0,67],[40,55],[60,55],[98,70]]);
  const pair=[major,dip];
  assert.equal(repairCorridors(pair,detectCorridors(pair,[]),{...world,protectedArea:polygon([[30,54],[75,54],[75,80],[30,80]])}).repairs.length,0);
});
