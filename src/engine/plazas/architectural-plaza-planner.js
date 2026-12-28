import { cleanArea, empty, intersection, line, point, polygons, subtract, union, write, xy } from '../geometry/geometry.js';
import { poseOnRun } from './plaza-architecture.js';
import { moduleProposals } from './plaza-modules.js';
import { vehicleBarrierProposals } from './ordinary-plaza-refinement.js';
import { add, clamp, decomposePlaza, describeRoom, distance, dot, gatheringVoid } from './plaza-rooms.js';
import { retainsTerminals, sharedPlazaRoutes, terminalAccess } from './plaza-shared-routes.js';
import { attachAmenities, placeSocialPatch, placeVendorPad, programRooms, scoreActivityPlan } from './plaza-activity-program.js';
import { vendorVariants } from './plaza-activity-settings.js';

const nonBollard = modules => modules.filter(module=>module.items.some(item=>item.kind!=='bollard'));

function site(kind, pose, u=0, v=0, facing=pose.inward) {
  return { kind, site: { center:add(add(pose.at,pose.tangent,u),pose.inward,v),
    tangent: [facing[1],-facing[0]], inward:facing, role:pose.role ?? 'activity', use:pose.use } };
}
function moduleProposal(type, variant, pose, sites, allowSingle=false) {
  return {type,variant,sites,axis:pose.tangent,alignment:1,suitability:1,rank:1,allowSingle};
}

function makeState(context, terminals, initialAccess, mandatory=[]) {
  terminals=[...terminals];initialAccess=initialAccess.map(layer=>[...layer]);
  const state = { modules:[], items:[], clearance:context.clearance, physicalArea:context.existingArea, operatingArea:context.existingArea,
    rejectionCounts:{}, attemptCount:0 };
  const reject = (candidate, reason, phase) => {
    state.rejectionCounts[reason]=(state.rejectionCounts[reason]??0)+1;
    context.trace?.event('architectural-reject',{phase,candidateId:candidate?.traceId??null,reason});
    return false;
  };
  state.reject=reject;
  state.install = (candidate,phase,room=null) => {
    if (!candidate) return reject(null,'module-validation',phase);
    if (room && !room.shape.buffer(0.01).covers(candidate.boundary)) return reject(candidate,'outside-room',phase);
    const area=context.shape.getArea();
    if(state.physicalArea+candidate.physicalArea>area*0.15||state.operatingArea+candidate.operatingArea>area*0.22)
      return reject(candidate,'composition-coverage-budget',phase);
    if(state.modules.some(other=>other.boundary.intersects(candidate.boundary)||other.reservation.intersects(candidate.reservation)))
      return reject(candidate,'module-conflict',phase);
    const spacing={tree:3.2,streetlight:9,bikeRack:5,trashBin:13};
    if(candidate.items.some(item=>spacing[item.kind]&&[...context.adjacentStreet,...state.items].some(other=>
      item.kind===other.kind&&distance(item.center,other.center)<spacing[item.kind]))) return reject(candidate,'fixture-spacing',phase);
    if(!retainsTerminals(candidate.nextClearance,terminals,initialAccess)) return reject(candidate,'terminal-clearance',phase);
    state.modules.push(candidate);state.items.push(...candidate.items);
    state.clearance=candidate.nextClearance;state.physicalArea+=candidate.physicalArea;state.operatingArea+=candidate.operatingArea;
    context.trace?.event('architectural-install',{phase,candidateId:candidate.traceId,variant:candidate.variant});
    return true;
  };
  state.context=(phase,protectedSpace,circulation,profile=context.profile)=>({...context,tracePhase:phase,protectedSpace,circulation,profile,
    earlier:[...context.earlier,...state.items],clearance:state.clearance,civicComposition:true});
  state.protectTerminal=at=>{
    const terminal={at,kind:'amenity-approach'};
    const access=terminalAccess(state.clearance,[terminal]);
    terminals.push(terminal);initialAccess.forEach((layer,i)=>layer.push(access[i][0]));
  };
  for(const module of mandatory) {
    state.modules.push(module);state.items.push(...module.items);state.clearance=module.nextClearance;
    state.physicalArea+=module.physicalArea;state.operatingArea+=module.operatingArea;
  }
  return state;
}

function installBarriers({shape,context,architecture,findBuilding,validate,seed,terminals,initialAccess}) {
  const state=makeState(context,terminals,initialAccess), mouths=[];
  for(const proposal of vehicleBarrierProposals(shape,context.walk,architecture,findBuilding)) {
    if(mouths.some(at=>distance(at,proposal.mouthCenter)<5))continue;
    const phase='mandatory-infrastructure';
    const candidate=validate(proposal,state.context(phase,empty,empty),seed+':barrier:'+mouths.length);
    if(state.install(candidate,phase))mouths.push(proposal.mouthCenter);
  }
  return state.modules;
}

function anchorPlan(room, state, context, validate, seed, kind) {
  if(!kind||!room||room.width<8||room.area<125)return null;
  const core=room.shape.buffer(-3.5);
  if(core.isEmpty())return null;
  const at = xy(core.getInteriorPoint().getCoordinate());
  // Reuse the existing complete landmark grammar, translated into the
  // room's focal frame. Try its perpendicular axis and coherent variants.
  const proposals = moduleProposals('landmark-ensemble', { frame: room.frame },
    { focalAt: at, anchors: [] }, context.palette, { landmark: kind });
  for (const [index, proposal] of proposals.entries()) {
    const phase = 'anchor';
    const candidate = validate(proposal, state.context(phase, empty, empty, 'public'), seed + ':landmark:' + index);
    if (candidate && state.install(candidate, phase, room)) {
      candidate.expectedSites=proposal.sites.map(spec=>({kind:spec.kind,center:spec.site.center,tangent:spec.site.tangent}));
      return { roomId: room.id, kind, module: candidate,
        halo: cleanArea(intersection(room.shape, candidate.boundary.buffer(0.65))) };
    }
  }
  return null;
}

function motifsFor(run,room,functionArchetype,alternative) {
  const commercial=run.use==='commercial'||run.use==='mixed-use';
  const shade=room.width>=5.0 && room.area>=35;
  const choices=[];
  if(commercial&&functionArchetype==='commercial-terrace'&&room.width>=6)
    choices.push({kind:'dining',pitch:3.5,depth:1.65});
  if(shade&&alternative!==1)choices.push({kind:'shade',pitch:5.2,depth:1.15});
  if(run.role==='wall')choices.push({kind:'alcove',pitch:4.35,depth:0.8});
  if(shade&&alternative===1)choices.push({kind:'shade',pitch:5.2,depth:1.15});
  if(run.role==='wall')choices.push({kind:'bench',pitch:2.8,depth:0.55});
  if(shade&&run.role==='street')choices.push({kind:'tree',pitch:4.8,depth:1.15});
  return choices;
}
function bayProposal(pose,motif) {
  if(motif.kind==='shade')return moduleProposal('seating-island','shaded-rail-bay',pose,
    [site('tree',pose,-1.3,motif.depth),site('bench',pose,1.3,0.55)]);
  if(motif.kind==='alcove')return moduleProposal('amenity-station','wall-seating-alcove',pose,
    [site('bench',pose,-1.05,0.55),site('planter',pose,1.1,0.55)]);
  if(motif.kind==='dining')return moduleProposal('dining-terrace','frontage-table-bay',pose,[site('tableSet',pose,0,motif.depth)],true);
  if(motif.kind==='tree')return moduleProposal('tree-row','street-tree-bay',pose,[site('tree',pose,0,motif.depth)],true);
  return moduleProposal('seating-island','wall-bench-bay',pose,[site('bench',pose,0,motif.depth)],true);
}

// Walk the actual frontage length in 0.6 m samples to identify the sections
// belonging to each irregular room. A common phase survives individual door
// and path interruptions: failures leave a gap rather than shuffling a row.
function roomRails(room,architecture) {
  const rails=[];
  for(const run of architecture.runs.filter(run=>run.length>=2.35&&(run.role==='wall'||run.role==='street'))) {
    const step=0.6, n=Math.ceil(run.length/step), intervals=[];
    let start=null;
    for(let i=0;i<=n;i++){
      const station=Math.min(run.length,i*run.length/n),pose=poseOnRun(run,station);
      const inside=room.shape.isWithinDistance(point(add(pose.at,pose.inward,0.18)),0.12);
      if(inside&&start===null)start=station;
      if((!inside||i===n)&&start!==null){
        const end=inside?station:Math.max(start,station-run.length/n);
        if(end-start>=2.35)intervals.push([start,end]);
        start=null;
      }
    }
    for(const [start,end]of intervals){
      const pose=poseOnRun(run,(start+end)/2);
      const reach=Math.min(2.2,room.width/2);
      if(!room.shape.isWithinDistance(point(add(pose.at,pose.inward,reach)),0.05))continue;
      rails.push({run,start,end,role:run.role,score:(end-start)*(run.role==='wall'?1.25:1),roomId:room.id});
    }
  }
  return rails.sort((a,b)=>b.score-a.score||a.run.id-b.run.id||a.start-b.start);
}
function railGeometry(rail, depth) {
  const steps=Math.max(1,Math.ceil((rail.end-rail.start)/1.5));
  const samples=Array.from({length:steps+1},(_,i)=>{
    const p=poseOnRun(rail.run,rail.start+(rail.end-rail.start)*i/steps);
    return add(p.at,p.inward,depth);
  });
  return line(samples);
}

function freeRailIntervals(rail,motif,available){
  const positions=[],step=0.45,n=Math.ceil((rail.end-rail.start)/step);
  let start=null;
  for(let i=0;i<=n;i++){
    const station=rail.start+(rail.end-rail.start)*i/n,pose=poseOnRun(rail.run,station);
    const usable=available.covers(point(add(pose.at,pose.inward,motif.depth)));
    if(usable&&start===null)start=station;
    if((!usable||i===n)&&start!==null){
      const end=usable?station:station-(rail.end-rail.start)/n;
      if(end-start>=1.4)positions.push([start,end]);
      start=null;
    }
  }
  return positions;
}
function furnishRails({room,rails,state,context,protectedSpace,circulation,validate,seed,alternative,functionArchetype}){
  const records=[];
  const maxRails=room.parti==='pocket'?1:room.parti==='court'?2:room.parti==='square'?3:0;
  let active=0;
  const fixed=union([protectedSpace,...context.findProtected(room.shape)]);
  for(const rail of rails.slice(0,Math.max(2,maxRails*2+1))){
    if(active>=maxRails)break;
    const id=room.id+'-rail-'+rail.run.id+'-'+Math.round(rail.start*10);
    const length=rail.end-rail.start;
    const options=motifsFor(rail.run,room,functionArchetype,alternative);
    let chosen=null;
    for(const motif of options){
      const n=Math.floor(length/motif.pitch);
      if(n<1)continue;
      const phase=(rail.start+rail.end-(n-1)*motif.pitch)/2;
      const available=cleanArea(subtract(intersection(room.shape,context.walk),union([fixed,...state.modules.map(module=>module.reservation)])));
      const intervals=freeRailIntervals(rail,motif,available);
      const stations=[];
      for(const [start,end]of intervals){
        const coherent=Array.from({length:n},(_,i)=>phase+i*motif.pitch).filter(station=>station>=start&&station<=end);
        stations.push(...coherent);
        // If a door breaks the global pattern, a lone complete alcove can
        // occupy the remaining segment on the same rail alignment.
        if(!coherent.length&&end-start>=Math.min(2.5,motif.pitch*0.65))stations.push((start+end)/2);
      }
      stations.sort((a,b)=>a-b);
      const bays=[];
      for(const [i,station] of stations.entries()){
        const pose=poseOnRun(rail.run,station),proposal=bayProposal(pose,motif);
        const phaseId='rail:'+id+':'+motif.kind+':'+i;
        const candidate=validate(proposal,state.context(phaseId,protectedSpace,circulation,motif.kind==='dining'?'public':context.profile),seed+':'+phaseId);
        const installed=state.install(candidate,phaseId,room);
        if(installed)Object.assign(candidate,{roomId:room.id,railId:id,bayId:id+'-bay-'+i,
          expectedSites:proposal.sites.map(spec=>({kind:spec.kind,center:spec.site.center,tangent:spec.site.tangent})),railRole:rail.role});
        bays.push({id:id+'-bay-'+i,station,center:add(pose.at,pose.inward,motif.depth),motif:motif.kind,installed,
          ...(installed?{candidateId:candidate.traceId,geometry:write(candidate.boundary),moduleVariant:candidate.variant}: {reason:'failed-shared-validation-or-composition-constraint'})});
      }
      const record={id,roomId:room.id,runId:rail.run.id,role:rail.role,use:rail.run.use,start:rail.start,end:rail.end,length,
        pitch:motif.pitch,phase,intervals,depth:motif.depth,motif:motif.kind,geometry:write(railGeometry(rail,motif.depth)),bays};
      context.trace?.event('rail-attempt',{rail:record});
      if(bays.some(bay=>bay.installed)){chosen=record;break;}
      chosen??=record;
    }
    if(chosen){records.push(chosen);if(chosen.bays.some(bay=>bay.installed))active++;}
  }
  return records;
}

export function scoreArchitecturalPlan(rooms,rails,voids,modules,anchors=[]) {
  const furnishings=nonBollard(modules), items=furnishings.flatMap(module=>module.items);
  const activeRooms=rooms.filter(room=>room.parti!=='passage');
  const activeArea=activeRooms.reduce((sum,room)=>sum+room.area,0);
  const seatLength=items.reduce((sum,item)=>sum+(item.kind==='bench'?item.length:item.kind==='tableSet'?(item.chairCount??0)*0.45:0),0);
  const seatingTarget=activeArea/30;
  const trees=items.filter(item=>item.kind==='tree');
  const canopy=trees.reduce((sum,item)=>sum+Math.PI*(item.canopyDiameter/2)**2,0);
  const canopyTarget=activeRooms.filter(room=>room.parti==='court'||room.parti==='square').reduce((sum,room)=>sum+room.area*0.18,0);
  const bays=rails.flatMap(rail=>rail.bays), installedIds=new Set(furnishings.map(module=>module.bayId).filter(Boolean));
  const installed=bays.filter(bay=>installedIds.has(bay.id));
  const actualAnchors=anchors.filter(anchor=>furnishings.includes(anchor.module));
  const useful=items.length>0;
  const functional=useful?0.75*clamp(seatLength/Math.max(1,seatingTarget))+0.25*(canopyTarget?clamp(canopy/canopyTarget):clamp(items.length/2)):0;
  const railModules=furnishings.filter(module=>module.railId);
  const alignment=railModules.length?railModules.reduce((sum,module)=>sum+module.items.reduce((value,item,i)=>{
    const expected=module.expectedSites[i], actual=[Math.cos(item.bearingRadians),Math.sin(item.bearingRadians)];
    return value+(expected&&expected.kind===item.kind?Math.abs(dot(expected.tangent,actual))*clamp(1-distance(expected.center,item.center)/0.8):0);
  },0)/Math.max(module.items.length,module.expectedSites.length),0)/railModules.length:actualAnchors.length?1:0;
  const order=useful?alignment*(installed.length?0.65+0.35*clamp(installed.length/Math.max(1,bays.length)):actualAnchors.length?0.8:0):0;
  const utilized=activeRooms.filter(room=>rails.some(rail=>rail.roomId===room.id&&rail.bays.some(bay=>installedIds.has(bay.id)))||actualAnchors.some(anchor=>anchor.roomId===room.id));
  const activation=activeRooms.length?utilized.length/activeRooms.length:0;
  const edgeCoverage=rails.length?clamp(rails.reduce((sum,rail)=>sum+rail.bays.filter(b=>installedIds.has(b.id)).length*rail.pitch,0)/Math.max(1,rails.reduce((sum,rail)=>sum+rail.length,0))):0;
  const seats=items.filter(item=>item.kind==='bench');
  const supported=seats.filter(seat=>furnishings.some(module=>module.items.includes(seat)&&
    (module.railRole==='wall'||module.type==='landmark-ensemble'||module.items.some(item=>item.kind==='tree'||item.kind==='planter')))).length;
  const relationships=seats.length?supported/seats.length:items.some(item=>item.kind==='tableSet')?1:0;
  const coherence=useful?0.45*relationships+0.3*clamp(furnishings.filter(module=>module.items.length>=2).length/Math.max(1,furnishings.length))+0.25*order:0;
  const balance=activation;
  const openSpace=voids.length?voids.reduce((sum,v)=>sum+clamp(v.shape.getArea()/Math.max(1,v.target))*clamp(v.shape.getArea()/Math.max(1,v.shape.convexHull().getArea())),0)/voids.length:0;
  const spaceUtilization=0.6*activation+0.4*edgeCoverage;
  const total=100*(0.25*functional+0.2*order+0.2*spaceUtilization+0.15*coherence+0.1*balance+0.1*openSpace);
  return {total,applicable:activeRooms.length>0,functional,architecturalOrder:order,spaceUtilization,coherence,balance,openSpace,seatingLength:seatLength,seatingTarget,
    canopyArea:canopy,canopyTarget,edgeCoverage,alignment,relationships,activeRooms:utilized.length,furnishableRooms:activeRooms.length,installedBays:installed.length,attemptedBays:bays.length};
}

export function planArchitecturalPlaza({shape,context,design,architecture,findBuilding,validate,options,seed,activityRequests}){
  const {rooms,morphology}=decomposePlaza(shape,architecture);
  const programmed=activityRequests!==undefined;
  const roomPrograms=programmed?programRooms(rooms,design,activityRequests):null;
  const terminals=[...design.circulation.portals.map(at=>({at,kind:'portal'})),...design.circulation.doorAnchors.map(at=>({at,kind:'entrance'}))];
  const initialAccess=terminalAccess(context.clearance,terminals);
  const mandatory=installBarriers({shape,context,architecture,findBuilding,validate,seed,terminals,initialAccess});
  const roomRailMap=new Map(rooms.map(room=>[room.id,roomRails(room,architecture)]));
  const alternatives=[];
  for(const index of [0,1,2]){
    const state=makeState(context,terminals,initialAccess,mandatory);
    const requestedPad=programmed?roomPrograms.find(program=>program.requested.some(kind=>kind!=='social')):null;
    const padKind=requestedPad?.requested.find(kind=>kind!=='social');
    const padRoom=rooms.find(room=>room.id===requestedPad?.roomId);
    const anchor=programmed?(padKind&&!(padKind in vendorVariants)?anchorPlan(padRoom,state,context,validate,seed+':'+index,padKind):null):
      index===2?anchorPlan(rooms[0],state,context,validate,seed+':'+index,options.landmark):null;
    if(programmed&&anchor){anchor.module.roomId=anchor.roomId;anchor.module.items.filter(item=>item.kind===padKind).forEach(item=>item.activityKind=padKind);}
    const vendor=programmed&&padKind in vendorVariants?placeVendorPad({kind:padKind,room:padRoom,state,context,architecture,design,validate,seed:seed+':'+index,alternative:index}):null;
    const anchors=anchor?[anchor]:[];
    const pads=[...anchors,...(vendor?[vendor]:[])];
    if(vendor?.approach)state.protectTerminal(vendor.approach);
    const routing=sharedPlazaRoutes({shape,rooms,design,architecture,clearance:state.clearance,anchors:pads,alternative:index,
      ...(vendor?.approach && {amenityAccess:[vendor.approach]})});
    // Route reservations and named gathering pockets are part of the same
    // alternative. The void can be traversed; furnishing cannot occupy it.
    const voids=rooms.map(room=>gatheringVoid(room,pads.find(pad=>pad.roomId===room.id)?.halo)).filter(Boolean);
    const reserved=cleanArea(union([routing.corridors,...voids.map(v=>v.shape),...pads.map(a=>a.halo)]));
    const rails=[];
    const patches=[],supporting=[];
    const social=room=>{
      const program=roomPrograms.find(program=>program.roomId===room.id);
      const module=placeSocialPatch({room,program,state,context,protectedSpace:reserved,circulation:routing.corridors,validate,seed:seed+':'+index,alternative:index});
      if(module)patches.push(module);
    };
    for(const room of rooms.filter(room=>room.parti!=='passage')){
      // One alternative reserves a complete social patch before repetitive
      // rails. The other two retain the existing frontage-first rhythm.
      if(programmed&&index===1)social(room);
      rails.push(...furnishRails({room,rails:roomRailMap.get(room.id),state,context,protectedSpace:reserved,circulation:routing.corridors,
        validate,seed:seed+':'+index,alternative:index,functionArchetype:design.archetype}));
      if(programmed&&index!==1)social(room);
      if(programmed)supporting.push(...attachAmenities({room,state,context,design,validate,seed:seed+':'+index,
        protectedSpace:reserved,circulation:routing.corridors}));
    }
    let score=scoreArchitecturalPlan(rooms,rails,voids,state.modules,anchors);
    if(programmed)score=scoreActivityPlan(score,rooms,roomPrograms,state.modules,voids,routing);
    else {
      score.sharedRouteCoverage=1-routing.unlinked.length/Math.max(1,routing.terminals.length);
      score.total*=0.9+0.1*score.sharedRouteCoverage;
    }
    const roomDecisions=rooms.map(room=>({roomId:room.id,reason:room.parti==='passage'?'intentional-clear-passage':
      rails.some(rail=>rail.roomId===room.id&&rail.bays.some(bay=>bay.installed))||anchors.some(a=>a.roomId===room.id)||programmed&&state.modules.some(module=>module.roomId===room.id)?'furnished':
        roomRailMap.get(room.id).length?'no-complete-bay-fit':'no-usable-frontage-rail'}));
    const result={index,score,program:state.modules.map(module=>module.type),modules:state.modules,clearance:state.clearance,
      physicalArea:state.physicalArea,operatingArea:state.operatingArea,rails,voids,anchors,routing,roomDecisions,rejections:state.rejectionCounts};
    if(programmed){
      const feature=(module,kind,geometry,extra={})=>{
        module.activityId='activity-'+state.modules.indexOf(module);
        return {id:module.activityId,roomId:module.roomId,kind,candidateId:module.traceId,geometry:write(geometry),...extra};
      };
      result.activity={requested:activityRequests,roomPrograms,pads:pads.map(pad=>feature(pad.module,pad.kind,pad.halo,pad.approach?{approach:pad.approach,approachGeometry:pad.approachGeometry}:{})),
        patches:patches.map(module=>feature(module,module.variant,module.boundary)),supportingAmenities:supporting.map(module=>feature(module,module.variant,module.boundary)),
        unfulfilled:activityRequests.filter(kind=>!state.items.some(item=>item.activityKind===kind||kind==='social'&&item.kind==='tableSet'))
          .map(kind=>({kind,reason:roomPrograms.some(program=>program.requested.includes(kind))?'no-complete-validated-arrangement-in-selected-composition':'no-suitable-room'}))};
    }
    alternatives.push(result);
    context.trace?.event('architectural-alternative',{index,score,roomDecisions,rails,sharedPaths:routing.paths,unlinked:routing.unlinked,
      namedVoids:voids.map(v=>({...v,shape:undefined,geometry:write(v.shape)})),modules:state.modules.map(module=>module.traceId),rejections:state.rejectionCounts,
      ...(programmed&&{activity:result.activity})});
  }
  const selected=[...alternatives].sort((a,b)=>b.score.total-a.score.total||a.index-b.index)[0];
  const architectural={morphology,rooms:rooms.map(describeRoom),rails:selected.rails,sharedPaths:selected.routing.paths,
    terminals:selected.routing.terminals,unlinkedTerminals:selected.routing.unlinked,fallbackAccess:write(selected.routing.fallback),routeWidth:selected.routing.width,routeLength:selected.routing.length,
    namedVoids:selected.voids.map(v=>({roomId:v.roomId,reason:v.reason,target:v.target,geometry:write(v.shape)})),
    anchors:selected.anchors.map(a=>({roomId:a.roomId,kind:a.kind,geometry:write(a.halo),candidateId:a.module.traceId})),
    roomDecisions:selected.roomDecisions,mandatoryModules:mandatory.length,alternatives:alternatives.map(a=>({index:a.index,score:a.score,roomDecisions:a.roomDecisions})),
    ...(programmed&&{activity:selected.activity})};
  const selectedDesign={...design,morphology,circulation:{...design.circulation,routes:selected.routing.paths,corridors:selected.routing.corridors,
    unlinkedAnchors:selected.routing.unlinked.map(t=>t.at)},
    zones:{...design.zones,circulation:selected.routing.corridors,openSpace:cleanArea(union(selected.voids.map(v=>v.shape))),
      focal:cleanArea(union(selected.anchors.map(a=>a.halo))),
      activity:cleanArea(union(nonBollard(selected.modules).map(module=>module.boundary)))}};
  return {design:selectedDesign,alternatives,selected,architectural};
}
