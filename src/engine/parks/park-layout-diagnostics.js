import { cleanArea, intersection, line, point, polygons, readGeometry as read, subtract, union } from '../geometry/geometry.js';

const kinds=['promenade','primary','secondary','connector','scenic'];
const ratio=(a,b)=>b>0?a/b:0;
const sum=values=>values.reduce((total,value)=>total+value,0);
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);

function cycleRank(edges){
  const adjacent=new Map();
  for(const edge of edges){
    if(!adjacent.has(edge.from))adjacent.set(edge.from,[]);
    if(!adjacent.has(edge.to))adjacent.set(edge.to,[]);
    adjacent.get(edge.from).push(edge.to);adjacent.get(edge.to).push(edge.from);
  }
  const unseen=new Set(adjacent.keys());let components=0;
  while(unseen.size){const start=unseen.values().next().value,queue=[start];unseen.delete(start);components++;
    while(queue.length)for(const other of adjacent.get(queue.shift()))if(unseen.delete(other))queue.push(other);}
  return Math.max(0,edges.length-adjacent.size+components);
}

/** Common metrics for legacy exports and the landscape-room planner. */
export function parkLayoutDiagnostics(record){
  const boundary=read(record.boundary),area=boundary.getArea(),boundaryBand=boundary.getBoundary().buffer(12);
  const paths=record.paths.map(path=>({...path,line:read(path.centerline),surface:read(path.geometry)}));
  const pathLengths={},pathCoverage={},nearBoundaryLengths={};
  for(const kind of kinds){
    const selected=paths.filter(path=>path.kind===kind);
    pathLengths[kind]=sum(selected.map(path=>path.line.getLength()));
    pathCoverage[kind]=intersection(boundary,union(selected.map(path=>path.surface))).getArea();
    nearBoundaryLengths[kind]=sum(selected.map(path=>intersection(path.line,boundaryBand).getLength()));
  }
  const pathLength=sum(Object.values(pathLengths)),boundaryLength=sum(Object.values(nearBoundaryLengths));
  const networkSurface=cleanArea(intersection(boundary,union(paths.map(path=>path.surface))));
  const straightLength=sum(paths.filter(path=>{
    const coords=path.centerline.coordinates;return coords.length>1&&distance(coords[0],coords.at(-1))>0.05&&path.line.getLength()/distance(coords[0],coords.at(-1))<=1.015;
  }).map(path=>path.line.getLength()));
  const nonConnectorNetwork=union(paths.filter(path=>path.kind!=='connector').map(path=>path.line)).buffer(0.005);
  // A conservative interior cycle metric: discard connector-only and mostly
  // boundary-adjacent graph edges, then compute independent cycles on the rest.
  const interiorEdges=record.graph.edges.filter(edge=>{
    const geometry=read(edge.geometry),length=geometry.getLength();
    return length>0.01&&ratio(intersection(geometry,nonConnectorNetwork).getLength(),length)>0.8&&
      ratio(subtract(geometry,boundaryBand).getLength(),length)>0.5;
  });
  const sites=record.facilities.map(f=>f.access),nearest=sites.map((at,i)=>Math.min(...sites.filter((_,j)=>i!==j).map(other=>distance(other,at)))).filter(Number.isFinite);
  const facilityTypes={};
  for(const facility of record.facilities)facilityTypes[facility.kind]=(facilityTypes[facility.kind]??0)+1;
  const facilityHull=sites.length>2?union(sites.map(point)).convexHull().getArea():0;
  const lawn=read(record.actualLawns??record.lawns),lawnArea=lawn.getArea(),largestLawn=Math.max(0,...polygons(lawn).map(part=>part.getArea()));
  const clearance=read(record.actualRobotCenterSurface??record.robotCenterSurface);
  const eligible=paths.filter(path=>path.robotAccessible??path.kind!=='scenic');
  const robotEligibleLength=sum(eligible.map(path=>path.line.getLength()));
  const robotClearCenterlineLength=sum(eligible.map(path=>intersection(path.line,clearance).getLength()));
  const roomAllocation={};
  for(const room of record.rooms??[]){const entry=roomAllocation[room.role]??={count:0,area:0,facilities:0,landscapeArea:0};entry.count++;entry.area+=room.area;
    entry.facilities+=record.facilities.filter(f=>f.roomId===room.id).length;entry.landscapeArea+=intersection(lawn,read(room.geometry)).getArea();}
  return {area,pathLengths,pathCoverage,pathCoverageShares:Object.fromEntries(kinds.map(kind=>[kind,ratio(pathCoverage[kind],area)])),pathCoverageShare:ratio(networkSurface.getArea(),area),boundaryBandMeters:12,nearBoundaryLengths,
    nearBoundaryShare:ratio(boundaryLength,pathLength),majorNearBoundaryShare:ratio(nearBoundaryLengths.primary+nearBoundaryLengths.promenade,pathLengths.primary+pathLengths.promenade),
    straightPathLengthShare:ratio(straightLength,pathLength),independentGraphCycles:cycleRank(record.graph.edges),interiorCycleRank:cycleRank(interiorEdges),
    namedInteriorLoops:(record.loops??[]).filter(loop=>loop.interiorLength>=20&&loop.accessPoints.length>=2).length,
    scenicCircuits:(record.loops??[]).filter(loop=>loop.kind==='scenic'&&loop.accessPoints.length>=2).length,
    facilityCount:sites.length,facilityTypes,facilityHullShare:ratio(facilityHull,area),nearestFacilitySpacing:nearest.length?sum(nearest)/nearest.length:null,
    facilitiesNearBoundary:sites.filter(at=>boundaryBand.covers(point(at))).length,roomAllocation,roomCount:record.rooms?.length??0,
    lawnArea,largestLawn,largestLawnShare:ratio(largestLawn,lawnArea),robotCenterArea:clearance.getArea(),robotCenterShare:ratio(clearance.getArea(),area),
    robotEligibleLength,robotClearCenterlineLength,robotClearCenterlineShare:ratio(robotClearCenterlineLength,robotEligibleLength),
    entrances:record.entrances.length,accessibleEntrances:record.entrances.filter(g=>g.robotAccessible??!record.validation.unconnectedEntrances.includes(g.id)).length,
    destinations:record.facilities.length,accessibleDestinations:record.facilities.filter(f=>f.interaction.robotAccessible).length,
    graphComponents:record.validation.graphComponents,uncoveredGraphEdges:record.validation.finalUncoveredGraphEdges??record.validation.uncoveredGraphEdges};
}
