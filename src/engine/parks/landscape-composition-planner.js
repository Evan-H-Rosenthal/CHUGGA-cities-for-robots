import { seededRandom } from '../geometry/street-vectors.js';
import { cleanArea, empty, intersection, line, point, polygons, subtract, union, write, xy } from '../geometry/geometry.js';
import { catalogue, parkFrame, gateCandidates, facilityCandidate, connectivityGraph, upgradePromenade } from './large-park-planner.js';
import { parkPathDefaults, validParkWidths } from './large-park-settings.js';
import { robotDefaults } from '../pedestrian/robot.js';
import { distance, add } from './landscape-rooms.js';
import { nearestNetwork, landscapeRoute } from './landscape-paths.js';
import { readParkSite, composeMasses, conceptChoices } from './landscape-composition-field.js';
import { makeLandscapeRouter, traceWoodlandField } from './landscape-composition-routing.js';
import { compositionDiagnostics, compositionScore } from './landscape-composition-diagnostics.js';

const largest=shape=>polygons(shape).sort((a,b)=>b.getArea()-a.getArea())[0]??empty;
const graphComponents=graph=>{
  const adjacent=new Map(graph.nodes.map(n=>[n.id,[]]));
  for(const e of graph.edges){adjacent.get(e.from).push(e.to);adjacent.get(e.to).push(e.from);}
  const unseen=new Set(adjacent.keys());let count=0;
  while(unseen.size){const id=unseen.values().next().value,queue=[id];unseen.delete(id);count++;while(queue.length)for(const other of adjacent.get(queue.pop()))if(unseen.delete(other))queue.push(other);}
  return count;
};

function planActivityCenters(site,masses,concept,primaryWidth){
  const {shape,area,gates,axis,normal}=site,centers=[],facilities=[],rejections={},dry=cleanArea(subtract(shape,masses.water));
  const wants=concept==='woodland-ramble'?(area>12000?['kioskCourt','restroom']:[]):concept==='compact-green'?[]:
    concept==='civic-destination'?['cultural','kioskCourt','restroom']:concept==='great-meadow'?['kioskCourt','restroom','playground']:
    concept==='lake-centered'?['restaurantCourt','restroom','kioskCourt']:['playground','kioskCourt','restroom'];
  if(area<6500)wants.splice(1);
  if(!gates.length||!wants.length)return {centers,facilities,rejections};
  const padDomain=dry.buffer(-0.5),forecourtDomain=dry.buffer(-0.4);
  const choices=site.cells.filter(c=>c.depth>9&&c.gateDistance>9&&c.gateDistance<Math.min(55,site.scale*0.5)&&!masses.water.isWithinDistance(point(c.at),6));
  const score=c=>Math.abs(c.gateDistance-20)*0.25+(masses.meadow.covers(point(c.at))?20:0)+
    (concept==='lake-centered'&&!masses.water.isEmpty()?Math.abs(masses.water.distance(point(c.at))-12)*0.35:0)+c.h*2+Math.max(0,12-c.depth);
  choices.sort((a,b)=>score(a)-score(b));
  const reject=reason=>rejections[reason]=(rejections[reason]??0)+1;
  const used=[];
  // The terrace is the common address. Fit related facilities as a unit,
  // facing one forecourt, with coherent axis and short shared approaches.
  for(const [ci,requests] of [wants.slice(0,2),...(area>18000&&wants.length>2?[[wants[2]]]:[])].entries()){
    let best=null;
    for(const cell of choices.filter(c=>used.every(p=>distance(c.at,p)>35)).slice(0,34)){
      for(const v of [normal,normal.map(x=>-x),axis,axis.map(x=>-x)]){
        const hub=cell.at,u=[v[1],-v[0]],gathering=point(hub).buffer(ci?3.1:Math.min(6,Math.max(3.8,Math.sqrt(area)*0.04)));
        if(!forecourtDomain.covers(gathering)||intersection(gathering,masses.meadow).getArea()>gathering.getArea()*0.35){reject('forecourt-fit');continue;}
        const local=[];let offset=0;
        for(const kind of requests){
          const options=['restaurantCourt','cultural','playground'].includes(kind)?[kind,'kioskCourt']:[kind];
          let installed=null;
          for(const type of options){
            for(const dimensions of [...catalogue[type].variants].reverse()){
              const [w,h]=dimensions;
              for(const side of offset?[1,-1]:[0]){
                const across=side*(offset+w/2+1.8),at=add(add(hub,u,across),v,-h/2-6.2),f=facilityCandidate(type,dimensions,at,{u,v},0);
                const occupied=union([...facilities,...local].map(other=>other.apron));
                if(!padDomain.covers(f.apron)||intersection(f.apron,masses.meadow).getArea()>f.apron.getArea()*0.23||
                  occupied.isWithinDistance(f.apron,1.2)||gates.some(g=>f.apron.isWithinDistance(point(g.inside),primaryWidth+3))){reject('activity-pad-fit');continue;}
                const approach=line([f.access,hub]).buffer(primaryWidth/2);
                if(!dry.covers(approach)||intersection(approach,union([...facilities,...local,f].map(other=>other.restricted))).getArea()>0.002){reject('shared-approach-fit');continue;}
                installed={...f,frame:{u,v},clusterId:'activity-'+(ci+1)};break;
              }
              if(installed)break;
            }
            if(installed)break;
          }
          if(installed){local.push(installed);offset+=installed.dimensions[0]/2;}
        }
        const occupied=union([...facilities,...local].map(f=>f.restricted));
        const domain=cleanArea(subtract(dry,occupied)).buffer(-primaryWidth/2-0.12);
        if(!local.length||local.every(f=>f.category==='service')&&concept!=='lake-centered'||!polygons(domain).some(part=>gates.every(g=>part.covers(point(g.inside)))&&part.covers(point(hub))&&local.every(f=>part.covers(point(f.access))))){reject('activity-network-capacity');continue;}
        const value=local.length*8+local.filter(f=>f.category!=='service').length*4- score(cell)*0.16-local.reduce((sum,f)=>sum+distance(f.access,hub),0)*0.11;
        if(!best||value>best.value)best={hub,gathering,local,value,axis:u};
        if(local.length===requests.length&&score(cell)<5)break;
      }
      if(best?.local.length===requests.length)break;
    }
    if(best){used.push(best.hub);facilities.push(...best.local);centers.push({id:'activity-'+(ci+1),at:best.hub,axis:best.axis,gathering:best.gathering,facilities:best.local});}
  }
  return {centers,facilities,rejections};
}

function constructPlan(input,context,concept,index,random,emptyProgram=false){
  const {id,shape,land,settings,robot}=input,{site,baseClear,gates,primaryWidth,minWidth,radius}=context,area=site.area;
  const masses=composeMasses(site,concept,random,primaryWidth);
  if(concept==='lake-centered'&&masses.water.isEmpty())return {failure:'no-feasible-organizing-water'};
  const activity=emptyProgram?{centers:[],facilities:[],rejections:{}}:planActivityCenters(site,masses,concept,primaryWidth);
  const facilities=activity.facilities;
  const restricted=cleanArea(union([masses.water,...facilities.map(f=>f.restricted)])),free=cleanArea(subtract(shape,restricted));
  const domain=polygons(free.buffer(-primaryWidth/2-0.12)).find(part=>gates.every(g=>part.covers(point(g.inside)))&&activity.centers.every(c=>part.covers(point(c.at))))??empty;
  if(gates.length&&domain.isEmpty())return {failure:'no-common-gate-clearance-domain'};
  const paths=[],entrances=[],loops=[],terminals=[],omissions=[],failed=[],routing=[];
  const make=(centerline,kind,width,meta={})=>({id:id+'-path-'+(paths.length+1),kind,width,centerline,surface:centerline.buffer(width/2),robotAccessible:kind!=='scenic'&&width>=minWidth,...meta});
  const route=makeLandscapeRouter(site,domain,masses,concept);
  const connect=(from,to,kind='primary',width=primaryWidth,role='landscape-crossing',formal=false,router=route)=>{
    if(distance(from,to)<0.05)return true;
    const result=router(from,to,{formal});if(!result)return false;
    const candidate=make(result.centerline,kind,width,{role,routeStyle:result.style});
    if(!free.buffer(0.0005).covers(candidate.surface))return false;
    paths.push(candidate);routing.push({id:candidate.id,style:result.style,searchVisits:result.searchVisits??null});return true;
  };
  const gateNodes=gates.map((gate,i)=>({id:'gate-'+(i+1),at:gate.inside,gate}));
  const candidates=site.cells.filter(c=>domain.covers(point(c.at)));
  let focus=null;
  if(gates.length){
    const pairs=gateNodes.flatMap((a,i)=>gateNodes.slice(i+1).map(b=>({a,b,length:distance(a.at,b.at)}))).sort((a,b)=>b.length-a.length);
    const pair=pairs[0];
    if(concept==='civic-destination'&&activity.centers.length)focus=activity.centers[0].at;
    else if(concept==='valley-sequence')focus=[...candidates].sort((a,b)=>distance(a.at,site.origin)-distance(b.at,site.origin))[0]?.at;
    else if(concept==='lake-centered'){
      const shore=candidates.filter(c=>masses.water.distance(point(c.at))>=3&&masses.water.distance(point(c.at))<=10);
      focus=shore.sort((a,b)=>distance(a.at,site.origin)-distance(b.at,site.origin))[0]?.at;
    }
    const joined=[];
    if(pair){
      const formal=concept==='civic-destination'||concept==='compact-green';
      if(focus&&distance(pair.a.at,focus)>8&&distance(pair.b.at,focus)>8){
        if(!connect(pair.a.at,focus,'primary',primaryWidth,'composition-axis',formal)||!connect(focus,pair.b.at,'primary',primaryWidth,'composition-axis',formal))return {failure:'main-axis-fit'};
      }else if(!connect(pair.a.at,pair.b.at,'primary',primaryWidth,'main-crossing',formal))return {failure:'main-crossing-fit'};
      joined.push(pair.a,pair.b);
    }else {
      focus=focus??[...candidates].sort((a,b)=>b.depth-a.depth)[0]?.at;
      if(focus&&connect(gateNodes[0].at,focus,'primary',primaryWidth,'garden-approach'))joined.push(gateNodes[0]);
      else return {failure:'single-gate-interior-fit'};
    }
    for(const gate of gateNodes.filter(g=>!joined.includes(g))){
      const targets=nearestNetwork(gate.at,paths,domain,8);
      if(!targets.some(target=>connect(gate.at,target.at,'primary',primaryWidth,'gate-approach',concept==='compact-green')))return {failure:'gate-route-fit'};
      joined.push(gate);
    }
    for(const node of gateNodes){
      const gate=node.gate,connection=line([gate.inside,gate.threshold,gate.outside]),stub=line([gate.inside,gate.threshold]);
      const path=make(stub,'primary',primaryWidth,{role:'gate-stub'});path.surface=cleanArea(intersection(stub.buffer(primaryWidth/2),shape));paths.push(path);
      entrances.push({id:node.id,kind:'direct',threshold:gate.threshold,centerline:[gate.inside,gate.threshold,gate.outside],pathProbe:gate.inside,sidewalkProbe:gate.outside,
        transition:cleanArea(intersection(connection.buffer(primaryWidth/2),land)),roadHierarchy:gate.roadHierarchy,junctionDistance:gate.junctionDistance});
      terminals.push({id:node.id,kind:'entrance',at:node.at});
    }
  }
  // Activity anchors already exist; connect the shared forecourt first, then
  // each door to that forecourt. Direct attachment avoids redundant spurs.
  const connectorWidth=Math.max(minWidth,settings.connector);
  const connectorDomain=free.buffer(-connectorWidth/2-0.08);
  const connectorRoute=(a,b,options)=>landscapeRoute({from:a,to:b,domain:connectorDomain});
  for(const cluster of activity.centers){
    if(!nearestNetwork(cluster.at,paths,connectorDomain,8).some(target=>connect(cluster.at,target.at,'secondary',Math.max(minWidth,settings.secondary),'activity-center-link',false,connectorRoute)))return {failure:'activity-center-route-fit'};
    for(const f of cluster.facilities){
      if(!connect(f.access,cluster.at,'connector',connectorWidth,'shared-forecourt-approach',true,connectorRoute))return {failure:'activity-door-route-fit'};
    }
  }
  // A grown water feature is a semantic obstacle and may have a shoreline
  // overlook, but no facility or prior route is allowed to shrink its shape.
  if(!masses.water.isEmpty()){
    const shore=site.cells.filter(c=>connectorDomain.covers(point(c.at))&&masses.water.distance(point(c.at))>=2.4&&masses.water.distance(point(c.at))<=7)
      .sort((a,b)=>distance(a.at,focus??site.origin)-distance(b.at,focus??site.origin));
    let accepted=null;
    for(const c of shore.slice(0,18)){
      const targets=nearestNetwork(c.at,paths,connectorDomain,4);
      if(targets.some(target=>connect(c.at,target.at,'secondary',Math.max(minWidth,settings.secondary),'shore-overlook',false,connectorRoute))){accepted=c.at;break;}
    }
    if(!accepted)return {failure:'waterfront-access-fit'};
    facilities.push({kind:concept==='lake-centered'?'lake':'ornamentalPond',category:'water',shape:masses.water,restricted:masses.water,apron:masses.water,access:accepted,threshold:accepted,dimensions:[masses.water.getEnvelopeInternal().getWidth(),masses.water.getEnvelopeInternal().getHeight()],orientation:0});
  }
  if(concept==='civic-destination'&&area>6500&&settings.promenade>=primaryWidth)upgradePromenade(paths,free,settings.promenade);
  // Explore actual landscape transitions. A route joins the existing network
  // at both ends; an open lawn can remain open. No offset polygon is traced.
  if(area>5200&&paths.length&&concept!=='compact-green'){
    const secondaryWidth=Math.max(minWidth,settings.secondary),trailDomain=free.buffer(-secondaryWidth/2-0.12);
    const walkRouter=makeLandscapeRouter(site,trailDomain,masses,concept,{scenic:concept==='woodland-ramble'});
    const network=union(paths.filter(p=>p.robotAccessible).map(p=>p.centerline));
    const trailSites=site.cells.filter(c=>c.depth>6&&trailDomain.covers(point(c.at))&&network.distance(point(c.at))>8&&network.distance(point(c.at))<36);
    const scenicScore=c=>network.distance(point(c.at))*0.55+(masses.canopy.covers(point(c.at))?8:0)+(masses.meadow.covers(point(c.at))?-15:0)+
      (concept==='lake-centered'&&!masses.water.isEmpty()?Math.max(0,15-masses.water.distance(point(c.at))):0)+c.h*3;
    trailSites.sort((a,b)=>scenicScore(b)-scenicScore(a));
    let prior=null;
    for(let attempt=0;attempt<(concept==='woodland-ramble'&&area>20000?2:1);attempt++){
      let accepted=false;
      for(const c of trailSites.filter(c=>!prior||distance(c.at,prior)>30).slice(0,15)){
        const target=nearestNetwork(c.at,paths,trailDomain,12);
        const pair=target.flatMap((a,i)=>target.slice(i+1).map(b=>({a,b,sep:distance(a.at,b.at)}))).filter(t=>t.sep>22).sort((a,b)=>a.a.distance+a.b.distance-b.a.distance-b.b.distance)[0];
        if(!pair)continue;
        const trace=(a,b)=>concept==='woodland-ramble'?traceWoodlandField(site,masses,a,b,trailDomain)??walkRouter(a,b):walkRouter(a,b);
        const first=trace(pair.a.at,c.at),second=trace(c.at,pair.b.at);if(!first||!second)continue;
        const coordinates=[...first.centerline.getCoordinates().map(xy),...second.centerline.getCoordinates().slice(1).map(xy)],centerline=line(coordinates);
        const existing=union(paths.map(p=>p.centerline));
        if(!centerline.isSimple()||!trailDomain.covers(centerline)||centerline.getLength()>pair.sep*2.3+12||
          intersection(centerline,existing.buffer(5)).getLength()/centerline.getLength()>0.43)continue;
        const path=make(centerline,'secondary',secondaryWidth,{role:concept==='lake-centered'?'shoreland-stroll':concept==='woodland-ramble'?'woodland-ramble':'landscape-stroll',routeStyle:first.style+'+'+second.style});
        if(!free.covers(path.surface))continue;
        paths.push(path);
        loops.push({kind:path.kind,role:path.role,pathIds:[path.id],length:centerline.getLength(),accessPoints:[pair.a.at,pair.b.at],interiorLength:subtract(centerline,shape.getBoundary().buffer(10)).getLength()});
        prior=c.at;accepted=true;break;
      }
      if(!accepted)break;
    }
    // A small exploratory pedestrian trail may link two already established
    // routes in deep canopy. The robot network remains independently intact.
    if(concept==='woodland-ramble'&&area>10000&&loops.length){
      const domainScenic=free.buffer(-settings.scenic/2-0.1);
      for(const c of trailSites.filter(c=>masses.canopy.covers(point(c.at))&&(!prior||distance(c.at,prior)>20)).slice(0,10)){
        const targets=nearestNetwork(c.at,paths,domainScenic,8),pair=targets.flatMap((a,i)=>targets.slice(i+1).map(b=>({a,b}))).find(({a,b})=>distance(a.at,b.at)>18);
        if(!pair)continue;
        const a=traceWoodlandField(site,masses,pair.a.at,c.at,domainScenic),b=traceWoodlandField(site,masses,c.at,pair.b.at,domainScenic);
        if(!a||!b)continue;const trail=line([...a.centerline.getCoordinates().map(xy),...b.centerline.getCoordinates().slice(1).map(xy)]);
        if(!trail.isSimple()||!domainScenic.covers(trail)||intersection(trail,union(paths.map(p=>p.centerline)).buffer(4)).getLength()>trail.getLength()*0.4)continue;
        paths.push(make(trail,'scenic',settings.scenic,{role:'canopy-exploration',routeStyle:'warped-tensor-guidance'}));break;
      }
    }
  }
  facilities.forEach((f,i)=>{f.id=id+'-facility-'+(i+1);terminals.push({id:f.id,kind:'facility',at:f.access});});
  const gathering=union(activity.centers.map(c=>c.gathering));
  const gardenPaths=cleanArea(intersection(shape,union([...paths.map(p=>p.surface),gathering,...facilities.filter(f=>f.category==='court').map(f=>subtract(f.shape,f.restricted)),
    ...facilities.map(f=>subtract(intersection(f.apron,point(f.access).buffer(Math.max(radius+0.8,2))),f.restricted))])));
  const pedestrianOnly=cleanArea(subtract(union(paths.filter(p=>!p.robotAccessible).map(p=>p.surface)),union(paths.filter(p=>p.robotAccessible).map(p=>p.surface))));
  const clearGround=cleanArea(subtract(union([gardenPaths,...entrances.map(g=>g.transition)]),pedestrianOnly)).buffer(-Math.max(radius,0.75));
  const component=polygons(clearGround).find(part=>entrances.some(g=>part.covers(point(g.pathProbe))));
  const graph=connectivityGraph(paths),graphDomain=gardenPaths.buffer(0.005);
  const validation={unconnectedEntrances:entrances.filter(g=>!component?.covers(point(g.pathProbe))).map(g=>g.id),unconnectedDestinations:facilities.filter(f=>!component?.covers(point(f.access))).map(f=>f.id),failedRoutes:failed,
    graphComponents:graphComponents(graph),uncoveredGraphEdges:graph.edges.filter(e=>!graphDomain.covers(line(e.geometry.coordinates))).length,overlaps:intersection(gardenPaths,restricted).getArea(),outside:subtract(gardenPaths,shape).getArea()};
  if(validation.unconnectedEntrances.length||validation.unconnectedDestinations.length||validation.graphComponents>(paths.length?1:0)||validation.uncoveredGraphEdges||validation.overlaps>0.005||validation.outside>0.005)return {failure:'authoritative-park-validation',validation};
  const lawns=cleanArea(subtract(shape,union([gardenPaths,restricted]))),canopy=cleanArea(subtract(masses.canopy,union([restricted,gathering]))),openLawn=cleanArea(subtract(lawns,canopy));
  const landscape={...masses.landscape,canopyMass:write(canopy),openLawn:write(openLawn),clearing:write(intersection(openLawn,masses.meadow)),waterTargetShare:masses.waterDesire};
  const facilityRecords=facilities.map(f=>({id:f.id,clusterId:f.clusterId??null,kind:f.kind,category:f.category,geometry:write(f.shape),restrictedGeometry:write(f.restricted),allocationRegion:write(f.apron),
    dimensions:f.dimensions,orientation:f.orientation,...(f.building&&{building:{geometry:write(f.building),use:'commercial',entrance:f.threshold,deliveryPoint:add(f.threshold,f.frame.v,1.5)}}),
    ...(['service','cultural'].includes(f.category)&&{building:{geometry:write(f.shape),use:f.category==='cultural'?'cultural':f.kind,entrance:f.threshold,deliveryPoint:f.access}}),
    access:f.access,entrance:f.threshold,interaction:{kind:f.category==='water'?'scenic-view':f.category==='court'?'future-vendor-pickup':'delivery',at:f.access,geometry:write(intersection(gardenPaths,point(f.access).buffer(radius+0.8))),robotAccessible:!!component?.covers(point(f.access))}}));
  if(facilityRecords.some(f=>f.building&&!component?.covers(point(f.building.deliveryPoint))))return {failure:'building-delivery-clearance'};
  const record={id,program:concept,concept,planner:'landscape-composition-v1',boundary:write(shape),perimeterSidewalk:write(intersection(subtract(land,shape),shape.buffer(2.5))),
    analysis:{area,perimeter:shape.getLength(),roadExposure:context.roadExposure,localWidth:area*2/shape.getLength(),aspect:site.aspect,usableInterior:write(baseClear),gateCandidates:context.gateCount},
    landscape,activityCenters:activity.centers.map(c=>({id:c.id,at:c.at,axis:c.axis,geometry:write(c.gathering),facilityIds:c.facilities.map(f=>f.id)})),loops,
    facilities:facilityRecords,entrances:entrances.map(({transition,...g})=>({...g,transition:write(transition)})),
    paths:paths.map(({centerline,surface,...path})=>({...path,centerline:write(centerline),geometry:write(surface),length:centerline.getLength()})),graph,bridges:[],terminals,
    gatheringAreas:write(gathering),lawns:write(lawns),water:write(masses.water),pedestrianSurface:write(gardenPaths),pedestrianOnlySurface:write(pedestrianOnly),robotCenterSurface:write(clearGround),
    restrictedSurface:write(restricted),reservedLandscaping:write(intersection(lawns,canopy)),omissions,rejections:[{kind:'activity-centers',rejectionCounts:activity.rejections,samples:[]}],validation,
    routing,statistics:{facilityCount:facilities.length,pathLengths:Object.fromEntries(Object.keys(settings).map(kind=>[kind,paths.filter(p=>p.kind===kind).reduce((sum,p)=>sum+p.centerline.getLength(),0)])),lawnArea:openLawn.getArea(),largestLawn:largest(openLawn).getArea(),restrictedArea:restricted.getArea()}};
  record.layoutDiagnostics=compositionDiagnostics(record);
  const score=compositionScore(record);
  return {record,shape,paths:gardenPaths,pedestrianOnly,restricted,entrances,centerlines:paths.map(p=>p.centerline),facilities,score,index};
}

export function planLandscapeComposition({id,shape,land,pavement,seed,settings=parkPathDefaults,robot=robotDefaults,streetProfiles=[],junctions=[]}){
  if(!validParkWidths(settings))throw new RangeError('Invalid large park path widths');
  const radius=Math.hypot(robot.width,robot.length)/2+robot.margin,minWidth=Math.max(1.8,2*Math.max(radius,0.75)+0.15),primaryWidth=Math.max(minWidth,settings.primary);
  const baseClear=largest(shape.buffer(-primaryWidth/2-0.12)),selected=gateCandidates(shape,land,pavement,baseClear,primaryWidth,streetProfiles,junctions);
  const input={id,shape,land,settings,robot},key=seed+':landscape-composition:'+id,site=readParkSite(shape,parkFrame(shape),selected.selected,seededRandom(key+':field'));
  const context={site,baseClear,gates:selected.selected,primaryWidth,minWidth,radius,roadExposure:intersection(shape,pavement.buffer(12)).getArea()/shape.getArea(),gateCount:selected.candidates};
  const choices=conceptChoices(site,seededRandom(key+':concepts')),traces=[],valid=[];
  for(const [i,concept] of choices.entries()){
    let result;
    try {result=constructPlan(input,context,concept,i,seededRandom(key+':'+i));}
    catch(error){if(error instanceof TypeError||error instanceof ReferenceError||error instanceof RangeError)throw error;result={failure:'candidate-geometry-operation',validation:{message:String(error.message??error)}};}
    if(result.record){valid.push(result);traces.push({index:i,concept,accepted:true,score:result.score,metrics:result.record.layoutDiagnostics});}
    else traces.push({index:i,concept,accepted:false,reason:result.failure,validation:result.validation});
  }
  if(!valid.length){
    const result=constructPlan(input,context,'compact-green',choices.length,seededRandom(key+':fallback'),true);
    if(result.record){valid.push(result);traces.push({index:choices.length,concept:'compact-green',accepted:true,score:result.score,reason:'valid-minimal-composition'});}
    else throw new Error('No validated landscape composition for '+id+': '+JSON.stringify([...traces,{reason:result.failure,validation:result.validation}]));
  }
  const winner=valid.sort((a,b)=>b.score.total-a.score.total||a.index-b.index)[0];
  winner.record.composition={selectedCandidate:winner.index,score:winner.score,candidates:traces};
  return winner;
}
