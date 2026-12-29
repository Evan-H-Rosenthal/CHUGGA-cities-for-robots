import fs from 'node:fs';
import path from 'node:path';
import { createRoadSvg } from '../../src/exporters/roads/road-export.js';
import { readGeometry, polygon, subtract, spatialIndex, union, point } from '../../src/engine/geometry/geometry.js';
import { planExpandedStreets, finalizeExpandedStreets } from '../../src/engine/roads/expanded-streets.js';
import { planIntersectionTraffic } from '../../src/engine/roads/intersection-traffic.js';
import { inspectTrafficApproaches } from '../../src/engine/roads/road-refinement.js';
import { roadCrossings } from '../../src/engine/pedestrian/links.js';
import { seededRandom } from '../../src/engine/geometry/street-vectors.js';
import { expandedDefaults } from '../../src/engine/roads/mapgenerator-profiles.js';

const cases={152630715:[362,371],1788529936:[6,283],2765743710:[56,248],2373505765:[1,208],2966184137:[31,32],681448586:[6,282]};
const [destination='Workspace/RoadRoutingEvaluation',...seeds]=process.argv.slice(2);
for(const entry of fs.readdirSync('Workspace',{withFileTypes:true})){
  const seed=entry.name.match(/^CHUGGA-roads-(\d+)-/)?.[1];
  if(!entry.isDirectory()||!Object.hasOwn(cases,seed)||seeds.length&&!seeds.includes(seed))continue;
  const prior=JSON.parse(fs.readFileSync(path.join('Workspace',entry.name,'roads.json')));
  const bounds=polygon([[0,0],[prior.width,0],[prior.width,prior.height],[0,prior.height]]);
  const water=readGeometry(prior.water),pavement=readGeometry(prior.pavement),dryRoad=subtract(pavement,water);
  const streets=Object.fromEntries(Object.entries(prior.roadTypes).map(([kind,items])=>
    [kind,items.map(item=>readGeometry(item.centerline))]));
  const profiles=Object.values(streets).flat().map((shape,i)=>({...prior.laneLayout.configurations[i],shape}));
  const sourceShapes=new Map(profiles.map(p=>[p.shape,p.shape]));
  const preferences={...expandedDefaults,...prior.stageInputs[1].streetSettings};
  const plan=planExpandedStreets(streets,bounds,water,seed,preferences,true,new Map(),{
    sourceShapes,prepared:{profiles,preferences,random:seededRandom(seed+':road-routing-replay')}
  });
  const indexed=spatialIndex(plan.profiles,p=>p.pavement);
  const widthAt=at=>Math.max(6.1,...indexed(point(at)).map(p=>p.widthForCrossing));
  const roads=Object.fromEntries(Object.entries(streets).map(([kind,routes])=>[kind,routes.map(r=>r.getCoordinates())]));
  const empty=union([]);
  const {crossings,roadJunctions}=roadCrossings(roads,dryRoad,readGeometry(prior.sidewalk),empty,bounds,widthAt,
    kind=>kind==='main'||kind==='major',undefined,plan.profiles.map(p=>p.widthForCrossing),true,plan.junctions);
  const layout=finalizeExpandedStreets(plan,bounds,water,roadJunctions,crossings,empty,pavement,widthAt);
  const intersectionTraffic=planIntersectionTraffic(roadJunctions,roads,crossings,[],pavement,layout.median,plan,layout.parkingGround,true);
  const before=inspectTrafficApproaches(prior.intersectionTraffic,prior.laneLayout.lanes);
  const after=inspectTrafficApproaches(intersectionTraffic,layout.displayed.lanes);
  const examples=cases[seed].map(id=>{
    const {at}=prior.intersectionTraffic.find(j=>j.id===id);
    const match=intersectionTraffic.find(j=>(j.members??[j]).some(m=>Math.hypot(m.at[0]-at[0],m.at[1]-at[1])<.05));
    return {id,at,controller:match?.id??null,members:match?.members??null,validMovements:match?.movements.filter(m=>m.status==='candidate').length??0};
  });
  const report={schema:'chugga-road-routing-replay/1',seed,source:entry.name,centerlinesChanged:false,before,after,examples};
  const directory=path.join(destination,seed);
  fs.mkdirSync(directory,{recursive:true});
  fs.writeFileSync(path.join(directory,'routing-diagnostics.json'),JSON.stringify(report,null,2));
  fs.writeFileSync(path.join(directory,'road-diagnostics.svg'),createRoadSvg({...prior,crossings:[],signalPoles:[],intersectionTraffic,laneLayout:layout.displayed},true));
  fs.writeFileSync(path.join(directory,'intersection-traffic.json'),JSON.stringify({intersectionTraffic,laneLayout:layout.displayed}));
  console.log(seed,JSON.stringify({empty:[before.emptyApproaches,after.emptyApproaches],unroutable:[before.unroutableJunctions,after.unroutableJunctions],valid:[before.validMovements,after.validMovements],scc:[before.directedLaneNetwork.largestStrongComponent,after.directedLaneNetwork.largestStrongComponent],compounds:after.compoundJunctions,duplicate:[after.duplicateDirections,after.duplicateLaneRoles],examples:examples.map(e=>[e.id,e.controller,e.validMovements])}));
}
