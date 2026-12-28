import { seededRandom } from '../geometry/street-vectors.js';
import { cleanArea, empty, intersection, point, polygons, subtract, union, write, xy } from '../geometry/geometry.js';
import { add, clamp, distance, dot } from './plaza-rooms.js';
import { poseOnRun } from './plaza-architecture.js';
import { amenityDefaults, vendorVariants } from './plaza-activity-settings.js';
import { furnitureRectangle } from '../furnishings/furniture.js';

// Percentages of ordinary plazas. These are requests, and every installation
// still has to pass the normal geometric and navigation validators.
const requirements = { social: [22, 1.2], cart: [55, 1.8], newsstand: [85, 2.2], kiosk: [150, 2.8], fountain: [185, 4.4], sculpture: [125, 3.5] };

export function allocatePlazaAmenities(plazas, seed, settings = {}, findBuilding) {
  const preferences = Object.fromEntries(Object.entries(amenityDefaults).map(([kind, fallback]) => [kind,
    Number.isFinite(settings[kind]) ? Math.min(100, Math.max(0, settings[kind])) : fallback]));
  const sites = plazas.filter(plaza => plaza.use === 'plaza' && !plaza.civicCenter).map(plaza => {
    const area = plaza.shape.getArea(), at = xy(plaza.shape.getInteriorPoint().getCoordinate());
    const frontage = plaza.streetSidewalk?.isEmpty() === false ? intersection(plaza.shape, plaza.streetSidewalk.buffer(1)).getArea() : 0;
    const buildings = findBuilding?.(plaza.shape, 3) ?? [];
    const active = buildings.filter(building => ['commercial', 'mixed-use', 'office'].includes(building.use)).length / Math.max(1, buildings.length);
    return { id: plaza.id, shape: plaza.shape, at, area, frontage, active };
  });
  const assigned = new Map(), goals = {}, claimed = new Set();
  for (const kind of ['fountain', 'sculpture', 'kiosk', 'newsstand', 'cart', 'social']) {
    const [minArea, radius] = requirements[kind], vendor = kind in vendorVariants;
    const target = Math.round(sites.length * preferences[kind] / 100), selected = [];
    const eligible = sites.filter(site => site.area >= minArea && (!vendor || site.frontage >= 3) && !site.shape.buffer(-radius).isEmpty())
      .map(site => ({ ...site, quality: Math.min(3, Math.log(site.area / minArea + 1)) + (vendor ? Math.min(2, site.frontage / 16) + site.active : 0.25 * site.active)
        + seededRandom(seed + ':amenity:' + kind + ':' + site.id)() * 0.2 }));
    while (selected.length < target) {
      const candidates = eligible.filter(site => !selected.includes(site) && (kind === 'social' || !claimed.has(site.id)));
      const score = site => site.quality + (selected.length ? Math.min(1, Math.min(...selected.map(other => distance(site.at, other.at))) / 60) : 1);
      candidates.sort((a, b) => score(b) - score(a) || a.id - b.id);
      const next = candidates[0];
      if (!next) break;
      selected.push(next);
      if (kind !== 'social') claimed.add(next.id);
      assigned.set(next.id, [...(assigned.get(next.id) ?? []), kind]);
    }
    goals[kind] = { target, screenedSites: eligible.length, assigned: selected.map(site => site.id) };
  }
  return { preferences, assigned, goals, ordinaryIds: new Set(sites.map(site=>site.id)) };
}

export function describeAmenityAllocation(allocation, items) {
  const goals = Object.fromEntries(Object.entries(allocation.goals).map(([kind, goal]) => {
    const installed = [...new Set(items.filter(item => allocation.ordinaryIds.has(item.plazaId) &&
      (item.activityKind === kind || kind === 'social' && item.kind === 'tableSet')).map(item => item.plazaId))];
    return [kind, { ...goal, installed, shortfall: Math.max(0, goal.target - installed.length),
      unfulfilledAssignments: goal.assigned.filter(id => !installed.includes(id)) }];
  }));
  return { preferences: allocation.preferences, goals };
}

export function programRooms(rooms, design, requested) {
  const eligible = rooms.filter(room => room.parti !== 'passage');
  const socialRoom = eligible.find(room => room.area >= 22 && room.width >= 3.2);
  const padRoom = eligible.find(room => room.width >= 5 && room.area >= 55);
  return rooms.map(room => {
    const assigned = requested.filter(kind => kind === 'social' ? room === socialRoom : room === padRoom);
    const activity = room.parti === 'passage' ? 'circulation' : assigned.some(kind => kind !== 'social') ? 'destination' :
      assigned.includes('social') ? 'social-seating' : design.archetype === 'commercial-terrace' && room.width >= 5 ? 'commercial-dining' :
        room.parti === 'square' ? 'open-civic-space' : 'relaxation';
    return { roomId: room.id, activity, requested: assigned,
      socialTarget: assigned.includes('social') || activity === 'commercial-dining' ? Math.min(3, Math.max(1, Math.floor(room.area / 85))) : 0,
      seatingTarget: room.parti === 'passage' ? 0 : Math.max(2, Math.ceil(room.area / 32)),
      shadeTarget: room.parti === 'court' || room.parti === 'square' ? room.area * 0.15 : 0 };
  });
}

function fixture(kind, frame, u = 0, v = 0, assetVariant) {
  return { kind, ...(assetVariant && { assetVariant }), site: { center: add(add(frame.at, frame.tangent, u), frame.inward, v),
    tangent: frame.tangent, inward: frame.inward, role: 'activity' } };
}
const proposal = (type, variant, frame, sites) => ({ type, variant, sites, axis: frame.tangent, alignment: 1, suitability: 1, rank: 1, allowSingle: sites.length === 1 });

// Sample in a room's own architectural frame. No positional jitter. Interior
// points of irregular residual polygons seed additional viable locations.
function frames(room, available, spacing = 2.3) {
  const { tangent, inward } = room.frame, [u0,u1] = room.u, [v0,v1] = room.v;
  const frameAt = at => ({ at, tangent, inward });
  const candidates = polygons(available).sort((a,b)=>b.getArea()-a.getArea()).map(part=>frameAt(xy(part.getInteriorPoint().getCoordinate())));
  const step = Math.max(spacing, Math.sqrt(room.area / 240));
  for(let u=u0+step/2;u<u1;u+=step) for(let v=v0+step/2;v<v1;v+=step) {
    const at=add(add([0,0],tangent,u),inward,v);
    if(available.covers(point(at))) candidates.push(frameAt(at));
  }
  return candidates;
}

function tryArrangements({ proposals, state, context, room, validate, seed, phase, protectedSpace, circulation, accept = () => true }) {
  for(const [index, candidateProposal] of proposals.entries()) {
    const candidate=validate(candidateProposal,state.context(phase,protectedSpace,circulation,'public'),seed+':'+phase+':'+index);
    if(candidate && !accept(candidate)) {
      state.reject(candidate,'pad-service-access',phase);
      continue;
    }
    if(state.install(candidate,phase,room)) {
      return Object.assign(candidate,{roomId:room.id, expectedSites:candidateProposal.sites.map(spec=>({kind:spec.kind,center:spec.site.center,tangent:spec.site.tangent}))});
    }
  }
  return null;
}

export function placeVendorPad({kind,room,state,context,architecture,design,validate,seed,alternative}) {
  const variant=vendorVariants[kind], phase='pad:'+kind;
  const streetRuns=architecture.runs.filter(run=>run.role==='street'&&run.length>=variant.length+1);
  const candidates=streetRuns.flatMap(run=>{
    const count=Math.min(12,Math.max(1,Math.floor(run.length/2.4)));
    return Array.from({length:count},(_,i)=>poseOnRun(run,(i+0.5)*run.length/count)).flatMap(pose=>[1.0,2.1,3.2].map(extra=>({
      at:add(pose.at,pose.inward,variant.width/2+variant.serviceDepth+variant.queueDepth+extra),tangent:pose.tangent,inward:pose.inward.map(n=>-n),role:'street'})));
  }).filter(frame=>room.shape.covers(point(frame.at)));
  const portals=design.circulation.portals;
  const proximity=frame=>Math.min(20,...portals.map(at=>distance(frame.at,at)));
  candidates.sort((a,b)=>proximity(a)-proximity(b));
  const ordered=alternative===1?[...candidates.slice(3),...candidates.slice(0,3)]:candidates;
  const proposals=ordered.slice(0,14).map(frame=>proposal('vendor-pad',kind,frame,[fixture('kiosk',frame,0,0,kind)]));
  let approach;
  const module=tryArrangements({proposals,state,context,room,validate,seed,phase,protectedSpace:empty,circulation:empty,
    accept: candidate => {
      const item=candidate.items[0], tangent=[item.facing[1],-item.facing[0]];
      const front=item.width/2+variant.serviceDepth+variant.queueDepth;
      // The street-facing front and both queue flanks are legitimate
      // approach areas. A single fixed point beyond the queue can fall on
      // an angled curb or in a neighboring fixture's clearance envelope.
      const serviceVicinity=furnitureRectangle(add(item.center,item.facing,front),tangent,item.facing,item.length+4.4,4.8);
      const approachGround=cleanArea(subtract(serviceVicinity,candidate.boundary.buffer(1.12)));
      for(const portal of [...portals].sort((a,b)=>distance(a,item.center)-distance(b,item.center))) {
        if(distance(portal,item.center)>18)continue;
        const connected=candidate.nextClearance.map(layer=>union(layer.components.filter(component=>component.isWithinDistance(point(portal),0.35))));
        if(connected.some(component=>component.isEmpty()))continue;
        const reachable=polygons(cleanArea(intersection(intersection(approachGround,connected[0]),connected[1]))).sort((a,b)=>b.getArea()-a.getArea());
        const part=reachable.find(part=>part.getArea()>=0.12);
        if(!part)continue;
        approach={at:xy(part.getInteriorPoint().getCoordinate()),geometry:write(part)};
        return true;
      }
      return false;
    }});
  if(!module)return null;
  module.items.forEach(item=>item.activityKind=kind);
  return {roomId:room.id,kind,module,approach:approach.at,approachGeometry:approach.geometry,halo:cleanArea(intersection(room.shape,module.boundary.buffer(0.35)))};
}

export function placeSocialPatch({room,program,state,context,protectedSpace,circulation,validate,seed,alternative}) {
  if(!program.socialTarget)return null;
  const available=cleanArea(subtract(intersection(room.shape,context.walk),union([protectedSpace,...context.findProtected(room.shape),...state.modules.map(module=>module.boundary)])));
  if(available.getArea()<3)return null;
  const core=available.buffer(-0.65);
  const candidates=frames(room,core).filter(frame=>!core.isEmpty()&&core.covers(point(frame.at)));
  const shade=state.items.filter(item=>item.kind==='tree');
  const score=frame=>Math.min(7,...shade.map(item=>distance(item.center,frame.at)))+Math.min(5,circulation.distance(point(frame.at)))*0.4;
  candidates.sort((a,b)=>score(a)-score(b));
  const layouts=program.socialTarget>=3?[[[[-2,0],[2,0],[0,3.5]],'four-seat']]:[];
  if(program.socialTarget>=2)layouts.push([[[-1.8,0],[1.8,0]],'four-seat'],[[[0,-1.35],[0,1.35]],'bistro']);
  layouts.push([[[0,0]],'four-seat'],[[[0,0]],'bistro']);
  if(room.width<5.5)layouts.sort((a,b)=>(a[1]==='bistro'?0:1)-(b[1]==='bistro'?0:1));
  for(const [offsets,variant] of layouts) {
    const proposals=candidates.slice(0,alternative===1?12:8).map(frame=>proposal('social-patch',variant+'-'+offsets.length,frame,
      offsets.map(([u,v])=>fixture('tableSet',frame,u,v,variant))));
    const module=tryArrangements({proposals,state,context,room,validate,seed,phase:'social-patch:'+room.id+':'+variant+':'+offsets.length,protectedSpace,circulation});
    if(module){module.items.forEach(item=>item.activityKind='social');return module;}
  }
  return null;
}

export function attachAmenities({room,state,context,design,validate,seed,protectedSpace,circulation}) {
  const members=state.modules.filter(module=>module.roomId===room.id).flatMap(module=>module.items);
  if(!members.length)return [];
  const seats=members.filter(item=>['bench','tableSet','kiosk'].includes(item.kind));
  const available=cleanArea(subtract(intersection(room.shape,context.walk),union([protectedSpace,...state.modules.map(module=>module.boundary)])));
  const cores=available.buffer(-0.32);
  const candidates=frames(room,cores,1.5);
  const result=[];
  for(const kind of ['trashBin','bikeRack','streetlight']) {
    const reference=kind==='bikeRack'?design.circulation.portals:seats.map(item=>item.center);
    if(!reference.length||kind==='streetlight'&&room.area<95||kind==='bikeRack'&&room.area<40)continue;
    if([...context.adjacentStreet,...state.items].some(item=>item.kind===kind && reference.some(at=>distance(at,item.center)<(kind==='streetlight'?12:kind==='trashBin'?10:6))))continue;
    const sorted=[...candidates].sort((a,b)=>Math.min(...reference.map(at=>distance(at,a.at)))-Math.min(...reference.map(at=>distance(at,b.at))));
    const proposals=sorted.filter(frame=>Math.min(...reference.map(at=>distance(at,frame.at)))<=5).slice(0,10)
      .map(frame=>proposal('supporting-amenity',kind,frame,[fixture(kind,frame)]));
    const module=tryArrangements({proposals,state,context,room,validate,seed,phase:'support:'+room.id+':'+kind,protectedSpace,circulation});
    if(module)result.push(module);
  }
  return result;
}

export function scoreActivityPlan(base, rooms, programs, modules, voids, routing) {
  const outcomes=programs.map(program=>{
    const room=rooms.find(room=>room.id===program.roomId), items=modules.filter(module=>module.roomId===room.id).flatMap(module=>module.items);
    const seats=items.reduce((sum,item)=>sum+(item.kind==='bench'?Math.floor(item.length/0.6):item.chairCount??0),0);
    const canopy=cleanArea(intersection(room.shape,union(items.filter(item=>item.canopyDiameter).map(item=>point(item.center).buffer(item.canopyDiameter/2))))).getArea();
    const tables=items.filter(item=>item.kind==='tableSet').length;
    const requested=program.requested.map(kind=>({kind,fulfilled:kind==='social'?tables>0:items.some(item=>item.activityKind===kind)}));
    const seating=program.seatingTarget?clamp(seats/program.seatingTarget):1;
    const shade=program.shadeTarget?clamp(canopy/program.shadeTarget):1;
    const social=program.socialTarget?clamp(tables/program.socialTarget):null;
    const support=seats||items.some(item=>item.kind==='kiosk')?Number(items.some(item=>['trashBin','streetlight','bikeRack'].includes(item.kind))):null;
    const fulfilment=requested.length?requested.filter(goal=>goal.fulfilled).length/requested.length:null;
    const terms=[{value:seating,weight:2},{value:shade,weight:1},...(social===null?[]:[{value:social,weight:4}]),
      ...(fulfilment===null?[]:[{value:fulfilment,weight:5}]),...(support===null?[]:[{value:support,weight:0.7}])];
    const value=terms.reduce((sum,term)=>sum+term.value*term.weight,0)/terms.reduce((sum,term)=>sum+term.weight,0);
    return {...program,seats,canopy,tables,requested,fulfilment:value,support};
  });
  const active=outcomes.filter(room=>room.activity!=='circulation');
  const fulfilment=active.length?active.reduce((sum,room)=>sum+room.fulfilment,0)/active.length:0;
  const placed=modules.filter(module=>module.roomId && module.items.some(item=>item.kind!=='bollard'));
  const order=placed.length?placed.reduce((sum,module)=>sum+module.items.reduce((value,item,i)=>{
    const expected=module.expectedSites?.[i], actual=[Math.cos(item.bearingRadians),Math.sin(item.bearingRadians)];
    return value+(expected&&expected.kind===item.kind?Math.abs(dot(expected.tangent,actual))*clamp(1-distance(expected.center,item.center)/0.8):0);
  },0)/Math.max(module.items.length,module.expectedSites?.length??0),0)/placed.length:0;
  const remaining=voids.length?base.openSpace:1;
  const routeCoverage=1-routing.unlinked.length/Math.max(1,routing.terminals.length);
  const total=100*(0.62*fulfilment+0.12*order+0.10*base.coherence+0.10*remaining+0.06*routeCoverage);
  return {...base,total,functional:fulfilment,programFulfilment:fulfilment,architecturalOrder:order,openSpace:remaining,sharedRouteCoverage:routeCoverage,activityOutcomes:outcomes};
}
