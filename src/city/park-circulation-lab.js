import { readGeometry as read, write, polygon, polygons, line, lines, point, empty, union, intersection, subtract, cleanArea, nearPoint, xy } from './semantics/geometry.js';
import { routeInside } from './semantics/plaza-design.js';
import { evaluateClearance } from './semantics/clearance.js';
import { robotDefaults } from './semantics/robot.js';
import { connectivityGraph } from './semantics/large-park-planner.js';

export const labDefaults={noiseSize:20,noiseAngle:90,rotation:0,spacing:20,secondarySpacing:12,width:3,secondaryWidth:2.2,water:false,openLandscape:false};
export const fixtures=[
  ['Broad rectangle',[[0,0],[150,0],[150,110],[0,110]]],
  ['Triangle',[[0,0],[130,0],[42,105]]],
  ['Long strip',[[0,0],[190,0],[190,48],[0,48]]],
  ['Concave park',[[0,0],[145,0],[145,55],[70,55],[70,140],[0,140]]],
].map(([id,coords])=>({id,boundary:write(polygon(coords)),entrances:coords.map((a,i)=>({threshold:a.map((v,j)=>(v+coords[(i+1)%coords.length][j])/2)}))}));

export function readParkExport(data){
  const parks=Array.isArray(data)?data:data.parks??data.largeParkArchitecture??data.semantics?.largeParkArchitecture??(data.site?[data.site]:data.boundary?[data]:[]);
  if(!Array.isArray(parks)||!parks.length)throw new Error('Select a CHUGGA large park JSON export containing parks.');
  return parks.map((park,index)=>{
    const finiteCoords=value=>Array.isArray(value)&&value.every(item=>Array.isArray(item)?finiteCoords(item):typeof item==='number'&&Number.isFinite(item));
    if(!park.boundary||!finiteCoords(park.boundary.coordinates))throw new Error('Park boundary must contain finite numeric coordinates.');
    const shape=read(park.boundary);
    if(shape.isEmpty()||!shape.isValid()||shape.getArea()<10||!['Polygon','MultiPolygon'].includes(shape.getGeometryType()))throw new Error('Invalid park boundary: '+(park.id??index));
    const water=park.water??null,openLandscape=park.openLandscape??park.landscape?.meadowCore??null;
    for(const geometry of [water,openLandscape])if(geometry&&(!finiteCoords(geometry.coordinates)||!['Polygon','MultiPolygon'].includes(geometry.type)||(!read(geometry).isEmpty()&&!read(geometry).isValid())))throw new Error('Invalid landscape constraint in '+(park.id??index));
    if(park.entrances&&!Array.isArray(park.entrances))throw new Error('Park entrances must be an array.');
    return {id:String(park.id??'park-'+(index+1)),boundary:park.boundary,entrances:park.entrances??[],water,openLandscape};
  });
}
const areaCoordinates=g=>polygons(g).map(p=>write(p).coordinates);
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function graphCount(graph){
  const adjacent=new Map(graph.nodes.map(n=>[n.id,[]]));
  for(const edge of graph.edges){adjacent.get(edge.from).push(edge.to);adjacent.get(edge.to).push(edge.from);}
  let count=0;const unseen=new Set(adjacent.keys());
  while(unseen.size){count++;const n=unseen.values().next().value,queue=[n];unseen.delete(n);while(queue.length)for(const other of adjacent.get(queue.pop()))if(unseen.delete(other))queue.push(other);}
  return count;
}

export async function generateLabPark(engine,site,seed,variant,settings,robot=robotDefaults){
  const start=performance.now(),boundary=read(site.boundary),env=boundary.getEnvelopeInternal(),bounds=[env.getMinX(),env.getMinY(),env.getMaxX(),env.getMaxY()];
  const center=xy(boundary.getInteriorPoint().getCoordinate()),scale=Math.sqrt(boundary.getArea()),constrained=variant==='constrained';
  const water=constrained&&settings.water?cleanArea(intersection(boundary,site.water&& !read(site.water).isEmpty()?read(site.water):intersection(boundary.buffer(-Math.max(5,settings.width*2)),point([center[0]+scale*0.19,center[1]]).buffer(scale*0.16)))):empty;
  const open=constrained&&settings.openLandscape?cleanArea(subtract(intersection(boundary,site.openLandscape&&!read(site.openLandscape).isEmpty()?read(site.openLandscape):intersection(boundary.buffer(-Math.max(5,settings.width*2)),point([center[0]-scale*0.12,center[1]]).buffer(scale*0.2))),water)):empty;
  const dry=cleanArea(subtract(boundary,union([water,open])));
  const widths=constrained?[settings.width,settings.secondaryWidth]:[settings.width];
  const domains=widths.map(width=>cleanArea(dry.buffer(-width/2-0.08)));
  const raw=await engine.generateParkStreamlines(String(seed),domains.map(areaCoordinates),bounds,settings);
  const paths=[];
  function install(geometry,width,kind){
    if(geometry.getLength()<0.15)return;
    const surface=cleanArea(intersection(dry,geometry.buffer(width/2)));
    if(surface.isEmpty())return;
    paths.push({id:'path-'+(paths.length+1),kind,width,centerline:geometry,surface});
  }
  raw.forEach((routes,i)=>routes.forEach(coords=>{
    if(coords.length<2)return;
    for(const piece of lines(intersection(line(coords),domains[i])))install(piece,widths[i],i?'secondary':'primary');
  }));
  // Attach gates to the native path network with the existing constrained router.
  // The interior landing represents the park side of the gate; no street or sidewalk is synthesized.
  const requiredRadius=Math.hypot(robot.width,robot.length)/2+robot.margin;
  const routeWidth=Math.max(constrained?Math.min(settings.width,settings.secondaryWidth):settings.width,requiredRadius*2+0.2),accessDomain=cleanArea(dry.buffer(-routeWidth/2-0.08)),routingDomain=accessDomain.buffer(0.001);
  const gates=[],failures=[];
  // Constrained generation can leave separate pieces around obstacles. Connect
  // only genuinely separate surface components, using actual native routes.
  // Preserve the original baseline without these additional network repairs.
  if(constrained&&!accessDomain.isEmpty()){
    for(let pass=0;pass<6;pass++){
      const components=polygons(cleanArea(union(paths.map(p=>p.surface)))).sort((a,b)=>b.getArea()-a.getArea());
      if(components.length<2)break;
      const main=paths.filter(p=>components[0].covers(p.centerline.getInteriorPoint()));
      const others=paths.filter(p=>!main.includes(p));
      const pairs=[];
      for(const a of main)for(const b of others){
        const [from,to]=nearPoint(a.centerline,b.centerline),d=distance(from,to);
        if(d<=Math.max(30,settings.secondarySpacing*3)&&routingDomain.covers(point(from))&&routingDomain.covers(point(to)))pairs.push({from,to,d});
      }
      let added=false;
      const ranked=pairs.sort((a,b)=>a.d-b.d);
      const direct=ranked.find(pair=>routingDomain.covers(line([pair.from,pair.to])));
      for(const pair of direct?[direct]:ranked.slice(0,2)){
        const points=routeInside(routingDomain,pair.from,pair.to);
        if(!points||pair.d<0.1)continue;
        install(line(points),routeWidth,'connection');added=true;break;
      }
      if(!added)break;
    }
  }
  for(const [i,gate] of site.entrances.entries()){
    const threshold=gate.threshold??gate.pathProbe;
    if(!Array.isArray(threshold)||threshold.length!==2||!threshold.every(Number.isFinite))continue;
    if(accessDomain.isEmpty()){failures.push(i+1);continue;}
    const inner=nearPoint(point(threshold),accessDomain)[1];
    const network=paths.map(p=>({p,at:nearPoint(point(inner),p.centerline)[1]})).filter(t=>routingDomain.covers(point(t.at))).sort((a,b)=>distance(inner,a.at)-distance(inner,b.at));
    let connector=null;
    const direct=network.find(target=>routingDomain.covers(line([inner,target.at])));
    for(const target of direct?[direct]:network.slice(0,3)){
      const coords=routeInside(routingDomain,inner,target.at);
      if(coords){connector=line(coords);break;}
    }
    const approach=line([threshold,inner]);
    if(!connector||!dry.buffer(0.002).covers(approach)){failures.push(i+1);continue;}
    install(connector,routeWidth,'entrance');install(approach,routeWidth,'entrance');
    const next=connector.getCoordinates().map(xy).find(at=>distance(at,inner)>0.1)??inner;
    const landing=distance(inner,next)>1?inner.map((v,j)=>v+(next[j]-v)/distance(inner,next)):next;
    gates.push({id:i+1,kind:'direct',threshold,pathProbe:inner,sidewalkProbe:landing,centerline:[inner,landing]});
  }
  const surface=cleanArea(union(paths.map(p=>p.surface)));
  const graph=connectivityGraph(paths);
  const clearance=evaluateClearance({pedestrian:surface,paths:surface,crossingLinks:[],entrances:gates,pathParts:polygons(surface),traversable:surface,parking:[],buildingPlans:[],curbs:[],plazaCandidates:[]},robot);
  const regions=polygons(cleanArea(subtract(boundary,union([surface,water])))).map((region,i)=>({id:i+1,area:region.getArea(),perimeter:region.getLength(),geometry:write(region)}));
  const lengths={};for(const p of paths)lengths[p.kind]=(lengths[p.kind]??0)+p.centerline.getLength();
  const uniqueLength=union(paths.map(p=>p.centerline)).getLength();
  return {schema:'chugga-park-circulation/1',id:site.id,seed:String(seed),variant,settings,robot,boundary:site.boundary,entrances:site.entrances,water:write(water),protectedLandscape:write(open),
    paths:paths.map(p=>({...p,centerline:write(p.centerline),surface:write(p.surface)})),regions,graph,clearance,
    diagnostics:{generationMs:performance.now()-start,area:boundary.getArea(),lengths,pathDensity:uniqueLength*10000/boundary.getArea(),pathSurfaceShare:surface.getArea()/boundary.getArea(),
      graphComponents:graphCount(graph),surfaceComponents:clearance.connectivity.rawComponents.length,robotComponents:clearance.connectivity.robotComponents.length,largestRobotComponentShare:clearance.connectivity.largestRobotComponentShare,cycles:graph.edges.length-graph.nodes.length+graphCount(graph),regionCount:regions.length,largestRegion:Math.max(0,...regions.map(r=>r.area)),failedGates:failures,
      accessibleGates:gates.filter((g,i)=>clearance.parkEntrances[i]?.robotAccessible).map(g=>g.id)}};
}
