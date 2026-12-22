import assert from 'node:assert/strict';
import test from 'node:test';
import { polygon, point, line, union, intersection, subtract, readGeometry as read } from '../src/city/semantics/geometry.js';
import { planLandscapePark } from '../src/city/semantics/landscape-park-planner.js';
import { constrainedLandscapeSpline } from '../src/city/semantics/landscape-paths.js';

const box=(x,y,w,h)=>polygon([[x,y],[x+w,y],[x+w,y+h],[x,y+h]]);
const fixture=(shape,seed)=>{const land=shape.buffer(2.4);return {id:'synthetic',shape,land,pavement:subtract(land.buffer(8),land),seed};};

test('landscape rooms are a reproducible partition with connected, clearance-valid interior rooms and circuits',()=>{
  const input=fixture(box(12,12,136,106),'42'),{record,paths,restricted}=planLandscapePark(input);
  assert.deepEqual(planLandscapePark(input).record,record);
  assert.equal(record.rooms.length,4);
  assert.equal(new Set(record.rooms.map(room=>room.role)).size,4);
  const areas=record.rooms.map(room=>read(room.geometry));
  assert(subtract(input.shape,union(areas)).getArea()<0.02);
  for(let i=0;i<areas.length;i++)for(let j=0;j<i;j++)assert(intersection(areas[i],areas[j]).getArea()<0.02);
  for(const f of record.facilities){assert(read(record.rooms.find(room=>room.id===f.roomId).geometry).covers(read(f.geometry)));assert(f.interaction.robotAccessible);}
  assert(intersection(paths,restricted).getArea()<0.01);
  assert(record.loops.length>=2);
  assert(record.loops.every(loop=>loop.accessPoints.length===2&&Math.hypot(loop.accessPoints[0][0]-loop.accessPoints[1][0],loop.accessPoints[0][1]-loop.accessPoints[1][1])>12));
  assert.equal(record.validation.graphComponents,1);
  assert.equal(record.validation.uncoveredGraphEdges,0);
  assert.deepEqual(record.validation.unconnectedDestinations,[]);
  assert.deepEqual(record.validation.unconnectedEntrances,[]);
  for(const gate of record.entrances)assert(read(record.robotCenterSurface).covers(point(gate.pathProbe)));
  assert(record.layoutDiagnostics.majorNearBoundaryShare<0.6);
  assert(record.layoutDiagnostics.robotClearCenterlineShare>0.9);
});

test('constrained spline rounds a deliberate bend without departing from its routing domain',()=>{
  const domain=box(0,0,30,30),points=[[2,2],[12,2],[12,22]];
  const curve=constrainedLandscapeSpline(points,domain);
  assert(curve.length>3);assert.deepEqual(curve[0],points[0]);assert.deepEqual(curve.at(-1),points.at(-1));
  assert(domain.covers(line(curve)));assert(line(curve).isSimple());
});
