import { seededRandom } from '../geometry/street-vectors.js';
import { cleanArea, empty, intersection, line, lines, nearPoint, point, polygons, subtract, union, write, xy } from '../geometry/geometry.js';
import { catalogue, chooseProgram, parkFrame, gateCandidates, candidatesFor, facilityCandidate, connectivityGraph, upgradePromenade } from './large-park-planner.js';
import { parkPathDefaults, validParkWidths } from './large-park-settings.js';
import { robotDefaults } from '../pedestrian/robot.js';
import { partitionLandscapeRooms, chooseRoomAnchor, describeLandscapeRooms, distance, center, add } from './landscape-rooms.js';
import { landscapeRoute, roomInterfaceGuide, nearestNetwork, landscapeLoop } from './landscape-paths.js';
import { parkLayoutDiagnostics } from './park-layout-diagnostics.js';

function roomFacilities(room,program){
  switch(room.role){
    case 'commercial':return [room.area>3600?'restaurantCourt':'kioskCourt',...(room.area>2200?['restroom']:[])];
    case 'recreational':return [program==='recreational'?'basketball':'playground',...(room.area>2400?['tennis']:[]),...(room.area>3500?['playground','restroom']:[])];
    case 'waterfront':return ['pond'];
    case 'civic':return [...(program==='cultural'||room.area>5000?['cultural']:[]),...(room.area>3500?['restroom']:[])];
    default:return [];
  }
}

function summarizeGraph(graph){
  const adjacent=new Map(graph.nodes.map(node=>[node.id,[]]));
  for(const edge of graph.edges){adjacent.get(edge.from).push(edge.to);adjacent.get(edge.to).push(edge.from);}
  const unseen=new Set(graph.nodes.map(node=>node.id));let components=0;
  while(unseen.size){const start=unseen.values().next().value,queue=[start];unseen.delete(start);components++;
    while(queue.length)for(const other of adjacent.get(queue.shift()))if(unseen.delete(other))queue.push(other);}
  return components;
}

/** Independent landscape-room experimental planner. Existing park engine is unchanged. */
export function planLandscapePark({id,shape,land,pavement,seed,settings=parkPathDefaults,robot=robotDefaults,streetProfiles=[],junctions=[]}){
  if(!validParkWidths(settings))throw new RangeError('Invalid large park path widths');
  const random=seededRandom(seed+':landscape-rooms:'+id),radius=Math.hypot(robot.width,robot.length)/2+robot.margin;
  const minimumWidth=Math.max(1.8,2*radius+0.15),primaryWidth=Math.max(minimumWidth,settings.primary),connectorWidth=Math.max(minimumWidth,settings.connector);
  const area=shape.getArea(),roadExposure=intersection(shape,pavement.buffer(12)).getArea()/area;
  const program=chooseProgram(shape,roadExposure,random),paths=[],facilities=[],omissions=[],rejections=[],loops=[],bridges=[];
  const baseClear=polygons(shape.buffer(-primaryWidth/2-0.12)).sort((a,b)=>b.getArea()-a.getArea())[0]??empty;
  const gates=gateCandidates(shape,land,pavement,baseClear,primaryWidth,streetProfiles,junctions);
  const rooms=partitionLandscapeRooms(shape,program,gates.selected,random);
  const protectedCores=union(rooms.map(room=>room.core));
  const preferred=cleanArea(subtract(baseClear,protectedCores.buffer(0.5)));
  const reachableRooms=rooms.filter(room=>{
    room.anchor=chooseRoomAnchor(room,preferred,shape)??chooseRoomAnchor(room,baseClear,shape);
    return !!room.anchor;
  });
  let nextPath=1,free=shape;
  const makePath=(centerline,kind,width,metadata={})=>({id:id+'-path-'+nextPath++,kind,width,centerline,surface:centerline.buffer(width/2),robotAccessible:width>=minimumWidth&&kind!=='scenic',...metadata});
  function install(from,to,kind,width,domain,guide=null,metadata={}){
    const route=landscapeRoute({from:from.at,to:to.at,domain,preferred:intersection(domain,preferred),guide});
    if(!route)return null;
    const path=makePath(route.centerline,kind,width,{from:from.id,to:to.id,routeStyle:route.style,...metadata});
    if(!free.buffer(0.001).covers(path.surface))return null;
    paths.push(path);return path;
  }
  const terminals=[],failed=[];
  const nodes=reachableRooms.map(room=>({id:room.id,kind:'room',at:room.anchor,room}));
  nodes.sort((a,b)=>distance(a.at,center(baseClear))-distance(b.at,center(baseClear)));
  const connected=nodes.length&&gates.selected.length?[nodes[0]]:[],pending=connected.length?nodes.slice(1):[];
  // Rooms establish a broad interior structure before gates or facilities attach.
  while(pending.length){
    const pairs=pending.flatMap(to=>connected.map(from=>({from,to,cost:distance(from.at,to.at)*(from.room.neighbors.includes(to.id)?0.8:1.25)}))).sort((a,b)=>a.cost-b.cost);
    let result=null;
    for(const {from,to}of pairs){
      const guide=roomInterfaceGuide(from.room,to.room,preferred,shape);
      if(install(from,to,'primary',primaryWidth,baseClear,guide,{role:'room-spine',roomIds:[from.id,to.id]})){result=to;break;}
    }
    if(!result){failed.push(...pending.map(node=>node.id));break;}
    connected.push(result);pending.splice(pending.indexOf(result),1);
  }
  terminals.push(...connected);
  const entrances=[];
  for(const [index,gate]of gates.selected.entries()){
    const terminal={id:'gate-'+(index+1),kind:'entrance',at:gate.inside};
    const targets=[...connected.map(node=>({...node,distance:distance(node.at,terminal.at)})),...nearestNetwork(terminal.at,paths,baseClear)]
      .filter(target=>distance(target.at,terminal.at)>0.03).sort((a,b)=>a.distance-b.distance);
    const guide=add(gate.inside,gate.inward,Math.min(7,Math.max(3,primaryWidth)));
    let joined=false;
    for(const target of targets.slice(0,10))if(install(terminal,target,'primary',primaryWidth,baseClear,guide,{role:'gate-approach'})){joined=true;break;}
    if(!joined){failed.push(terminal.id);continue;}
    const centerline=line([gate.inside,gate.threshold,gate.outside]),transition=cleanArea(intersection(centerline.buffer(primaryWidth/2),land));
    const stub=line([gate.inside,gate.threshold]);
    paths.push({...makePath(stub,'primary',primaryWidth,{role:'gate-stub',from:terminal.id,to:terminal.id+'-threshold'}),surface:cleanArea(intersection(stub.buffer(primaryWidth/2),shape))});
    entrances.push({id:terminal.id,kind:'direct',threshold:gate.threshold,centerline:[gate.inside,gate.threshold,gate.outside],pathProbe:gate.inside,sidewalkProbe:gate.outside,transition,roadHierarchy:gate.roadHierarchy,junctionDistance:gate.junctionDistance});
    terminals.push(terminal);
  }
  if(!entrances.length)omissions.push({kind:'public-network',reason:'no-connected-public-gate'});
  // Designate the strongest real room-to-room axis as a promenade, with
  // narrower approaches before the gates and subsidiary paths.
  if(area>4500&&settings.promenade>=primaryWidth)upgradePromenade(paths,shape,settings.promenade);
  // A small civic forecourt is the room's destination, with no furniture.
  const gathering=union(connected.filter(node=>['civic','commercial'].includes(node.room.role)).map(node=>intersection(node.room.shape,point(node.at).buffer(Math.min(4,Math.max(2.2,Math.sqrt(node.room.area)*0.065))))));
  let occupied=empty;
  for(const room of rooms.filter(room=>connected.some(node=>node.id===room.id)&&entrances.length)){
    const frame=room.frame,sites=candidatesFor(room.shape,frame,random);
    const requests=roomFacilities(room,program);
    for(const kind of requests){
      const entry=catalogue[kind];
      if(room.area<Math.min(...entry.variants.map(([w,h])=>(w+8)*(h+8)))){omissions.push({kind,roomId:room.id,reason:'room-capacity'});continue;}
      const pathArea=union([...paths.map(path=>path.surface),gathering]);
      const hub=point(room.anchor),ranked=[...sites].map(site=>({...site,score:Math.abs(pathArea.distance(point(site.at))-9)*0.8+distance(site.at,room.anchor)*0.15+site.tie*7}))
        .sort((a,b)=>a.score-b.score);
      let installed=null,attempts=0;const rejectionCounts={},samples=[];
      const reject=(candidate,reason)=>{rejectionCounts[reason]=(rejectionCounts[reason]??0)+1;if(samples.length<3)samples.push({reason,geometry:write(candidate.shape)});};
      for(const dimensions of entry.variants){
        for(const site of ranked.slice(0,75)){
          const f=facilityCandidate(kind,dimensions,site.at,frame,site.tie*6.28);attempts++;
          if(!room.shape.buffer(-0.5).covers(f.apron)){reject(f,'room-fit');continue;}
          if(pathArea.isWithinDistance(f.apron,0.5)||f.apron.isWithinDistance(hub,2.5)){reject(f,'reserved-room-circulation');continue;}
          if(facilities.some(other=>other.apron.isWithinDistance(f.apron,2))){reject(f,'facility-spacing');continue;}
          if(facilities.filter(other=>other.roomId===room.id).reduce((sum,other)=>sum+other.apron.getArea(),0)+f.apron.getArea()>room.area*0.58){reject(f,'room-open-space-budget');continue;}
          const candidateFree=cleanArea(subtract(shape,union([occupied,f.restricted]))),domain=candidateFree.buffer(-connectorWidth/2-0.06);
          if(!domain.covers(point(f.access))){reject(f,'access-envelope');continue;}
          const targets=nearestNetwork(f.access,paths,domain,6);
          const fId=id+'-facility-'+(facilities.length+1);
          for(const target of targets){
            if(target.distance>Math.max(35,Math.sqrt(room.area)*0.75))continue;
            const route=landscapeRoute({from:f.access,to:target.at,domain,preferred:intersection(domain,preferred)});
            if(!route||!candidateFree.buffer(0.001).covers(route.centerline.buffer(connectorWidth/2)))continue;
            installed={...f,id:fId,roomId:room.id,frame};
            paths.push(makePath(route.centerline,'connector',connectorWidth,{role:'facility-access',facilityId:fId,roomId:room.id,from:fId,to:target.id,routeStyle:route.style}));
            occupied=cleanArea(union([occupied,f.restricted]));free=candidateFree;break;
          }
          if(installed)break;reject(f,'no-valid-room-route');
        }
        if(installed)break;
      }
      rejections.push({kind,roomId:room.id,attempts,rejectionCounts,samples,accepted:!!installed});
      if(installed){facilities.push(installed);terminals.push({id:installed.id,kind:'facility',at:installed.access});}
      else {
        omissions.push({kind,roomId:room.id,reason:'no-complete-room-fit-with-access'});
        if(kind==='restaurantCourt'&&!requests.includes('kioskCourt'))requests.push('kioskCourt');
      }
    }
  }
  // Secondary rooms make deliberately different landscapes. Meadow and
  // shoreline loops are robot routes, woodland trails are narrow and scenic.
  for(const room of rooms.filter(room=>connected.some(node=>node.id===room.id)&&entrances.length)){
    const pond=facilities.find(f=>f.roomId===room.id&&f.kind==='pond');
    if(!(room.role==='meadow'||room.role==='woodland'||pond))continue;
    const kind=room.role==='woodland'?'scenic':'secondary',width=kind==='scenic'?settings.scenic:Math.max(minimumWidth,settings.secondary);
    const loop=landscapeLoop({room,pond,kind,width,paths,free,park:shape,preferred:free.buffer(-width/2-0.08),makePath});
    if(loop)loops.push(loop);else omissions.push({kind:room.role+'-loop',roomId:room.id,reason:'no-two-connected-loop-accesses'});
  }
  // Courtyard and spectator circulation are contained inside their activity room.
  if(connectorWidth<=2.5)for(const facility of facilities.filter(f=>['sports','playground'].includes(f.category))){
    const boundary=lines(facility.shape.buffer(connectorWidth/2+0.15).getBoundary())[0];if(!boundary)continue;
    const ring=line(boundary.getCoordinates().map(xy)),join=line([facility.access,nearPoint(point(facility.access),ring)[1]]);
    if(!free.buffer(0.001).covers(union([ring.buffer(connectorWidth/2),join.buffer(connectorWidth/2)])))continue;
    paths.push(makePath(ring,'connector',connectorWidth,{role:'facility-apron',facilityId:facility.id,roomId:facility.roomId}),makePath(join,'connector',connectorWidth,{role:'facility-apron-access',facilityId:facility.id,roomId:facility.roomId}));
  }
  const gardenPaths=cleanArea(union([...paths.map(path=>path.surface),gathering,...facilities.filter(f=>f.category==='court').map(f=>subtract(f.shape,f.restricted)),
    ...facilities.filter(f=>f.category!=='water').map(f=>subtract(intersection(f.apron,point(f.access).buffer(Math.max(radius+0.8,2))),f.restricted))]));
  const pedestrianOnly=cleanArea(subtract(union(paths.filter(path=>!path.robotAccessible).map(path=>path.surface)),union(paths.filter(path=>path.robotAccessible).map(path=>path.surface))));
  const restricted=cleanArea(union(facilities.map(f=>f.restricted))),lawns=cleanArea(subtract(shape,union([gardenPaths,restricted])));
  const clearGround=cleanArea(subtract(union([gardenPaths,...entrances.map(g=>g.transition)]),pedestrianOnly)).buffer(-Math.max(radius,0.75));
  const component=polygons(clearGround).find(part=>entrances.some(g=>part.covers(point(g.pathProbe))));
  const graph=connectivityGraph(paths),graphDomain=gardenPaths.buffer(0.005);
  const validation={unconnectedEntrances:entrances.filter(g=>!component?.covers(point(g.pathProbe))).map(g=>g.id),
    unconnectedDestinations:facilities.filter(f=>!component?.covers(point(f.access))).map(f=>f.id),failedRoutes:failed,
    graphComponents:summarizeGraph(graph),uncoveredGraphEdges:graph.edges.filter(edge=>!graphDomain.covers(line(edge.geometry.coordinates))).length,
    overlaps:intersection(gardenPaths,restricted).getArea(),outside:subtract(gardenPaths,shape).getArea()};
  const record={id,program,planner:'landscape-rooms-v1',boundary:write(shape),perimeterSidewalk:write(intersection(subtract(land,shape),shape.buffer(2.5))),
    analysis:{area,perimeter:shape.getLength(),roadExposure,localWidth:area*2/shape.getLength(),usableInterior:write(baseClear),gateCandidates:gates.candidates},
    rooms:describeLandscapeRooms(rooms,lawns),loops,
    facilities:facilities.map(f=>({id:f.id,roomId:f.roomId,kind:f.kind,category:f.category,geometry:write(f.shape),restrictedGeometry:write(f.restricted),allocationRegion:write(f.apron),dimensions:f.dimensions,orientation:f.orientation,
      ...(f.building&&{building:{geometry:write(f.building),use:'commercial',entrance:f.threshold,deliveryPoint:add(f.threshold,f.frame.v,1.5)}}),
      ...(['service','cultural'].includes(f.category)&&{building:{geometry:write(f.shape),use:f.category==='cultural'?'cultural':f.kind,entrance:f.threshold,deliveryPoint:f.access}}),
      access:f.access,entrance:f.threshold,interaction:{kind:f.category==='court'?'future-vendor-pickup':f.category==='water'?'scenic-view':'delivery',at:f.access,geometry:write(intersection(gardenPaths,point(f.access).buffer(radius+0.8))),robotAccessible:component?.covers(point(f.access))??false},
      ...(['sports','playground'].includes(f.category)&&{potentialFence:{type:'MultiLineString',coordinates:lines(f.shape.getBoundary()).map(ring=>ring.getCoordinates().map(xy))}})})),
    entrances:entrances.map(({transition,...g})=>({...g,transition:write(transition)})),paths:paths.map(({centerline,surface,...path})=>({...path,centerline:write(centerline),geometry:write(surface),length:centerline.getLength()})),
    graph,bridges,terminals:terminals.map(({id,kind,at})=>({id,kind,at})),gatheringAreas:write(gathering),lawns:write(lawns),water:write(union(facilities.filter(f=>f.category==='water').map(f=>f.shape))),
    pedestrianSurface:write(gardenPaths),pedestrianOnlySurface:write(pedestrianOnly),robotCenterSurface:write(clearGround),restrictedSurface:write(restricted),
    reservedLandscaping:write(intersection(lawns,union(rooms.filter(r=>r.role==='woodland').map(r=>r.shape)))),omissions,rejections,validation,
    statistics:{facilityCount:facilities.length,pathLengths:Object.fromEntries(Object.keys(settings).map(kind=>[kind,paths.filter(p=>p.kind===kind).reduce((sum,p)=>sum+p.centerline.getLength(),0)])),lawnArea:lawns.getArea(),largestLawn:Math.max(0,...polygons(lawns).map(p=>p.getArea())),restrictedArea:restricted.getArea()}};
  record.layoutDiagnostics=parkLayoutDiagnostics(record);
  return {record,shape,paths:gardenPaths,pedestrianOnly,restricted,entrances,centerlines:paths.map(p=>p.centerline),facilities};
}
