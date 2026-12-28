import fs from 'node:fs/promises';
import path from 'node:path';
import { createMapCheckpoints, defaults } from '../../public/vendor/mapgenerator/engine.mjs';
import { expandedDefaults, streetGenerationSettings } from '../../src/engine/roads/mapgenerator-profiles.js';
import { createPedestrianStages, buildPedestrianSemantics } from '../../src/engine/pipeline/stages/index.js';
import { robotDefaults } from '../../src/engine/pedestrian/robot.js';
import { amenityDefaults } from '../../src/engine/plazas/plaza-activity-settings.js';
const [directory,...seeds]=process.argv.slice(2);
await fs.mkdir(directory,{recursive:true});
const settings={...streetGenerationSettings({...defaults,width:500,height:500,radials:1},true),designRadialCenters:true,repairCircularRings:true,rebuildRadialGraph:true,upstreamCivicCenters:true};
const svgPath=g=>g.type==='Polygon'?g.coordinates.map(r=>'M'+r.map(p=>p.join(',')).join('L')+'Z').join(''):g.type==='MultiPolygon'?g.coordinates.map(r=>svgPath({type:'Polygon',coordinates:r})).join(''):g.type==='LineString'?'M'+g.coordinates.map(p=>p.join(',')).join('L'):'';
for(const seed of seeds){
  const start=performance.now();
  console.log('Generating',seed);
  const session=await createMapCheckpoints(seed,settings), street=await session.streets(settings), city=await session.buildings(settings);
  const stages=createPedestrianStages(street,{metricStreets:true,expandedSettings:expandedDefaults,designedPlazas:true,composedPlazas:true,refinedUrban:true,architecturalPlazas:true,activityPlazas:true,miniParkAlgorithms:true});
  const ground=stages.buildings(city).ground();
  console.log(seed,'ground',ground.preview().miniParkPlans.map(p=>[p.algorithm,p.entrances.length]));
  const model=ground.furniture(undefined,amenityDefaults,robotDefaults),final=buildPedestrianSemantics(model,robotDefaults);
  const parks=final.miniParkPlans, furniture=final.streetFurniture.filter(f=>f.miniParkId);
  const result={seed,settings,robot:robotDefaults,seconds:(performance.now()-start)/1000,parks,furniture,validation:final.validation};
  await fs.writeFile(path.join(directory,seed+'.json'),JSON.stringify(result,null,2));
  const cards=parks.map((p,i)=>{
    const coords=p.geometry.coordinates.flat(p.geometry.type==='Polygon'?1:2),xs=coords.map(p=>p[0]),ys=coords.map(p=>p[1]),x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y;
    const scale=Math.min(260/(w+6),220/(h+6)), left=(i%3)*300+20, top=Math.floor(i/3)*260+30;
    return '<g><text x="'+left+'" y="'+(top-9)+'" font-size="11">'+p.id+' · '+p.algorithm+'</text><g transform="translate('+left+' '+top+') scale('+scale+') translate('+(-x+3)+' '+(-y+3)+')"><path d="'+svgPath(p.geometry)+'" fill="#b6d7a8"/><path d="'+svgPath(p.paths)+'" fill="#eee8dc" fill-rule="evenodd"/>'+p.facilities.map(f=>'<path d="'+svgPath(f.restricted)+'" fill="'+(f.kind==='restaurant'?'#598bc4':f.kind==='water'?'#a1d8f6':'#d9b477')+'"/>').join('')+furniture.filter(f=>f.miniParkId===p.id).map(f=>(f.canopyDiameter?'<circle cx="'+f.center[0]+'" cy="'+f.center[1]+'" r="'+f.canopyDiameter/2+'" fill="#638f42" opacity=".3"/>':'')+'<path d="'+svgPath(f.geometry)+'" fill="#645548"/>').join('')+p.entrances.map(g=>'<circle cx="'+g.threshold[0]+'" cy="'+g.threshold[1]+'" r=".5" fill="'+(g.robotAccessible?'#e68a39':'#c24b51')+'"/>').join('')+'</g></g>';
  });
  await fs.writeFile(path.join(directory,seed+'.svg'),'<svg xmlns="http://www.w3.org/2000/svg" width="900" height="'+Math.max(260,Math.ceil(parks.length/3)*260)+'" font-family="Arial">'+cards.join('')+'</svg>');
  console.log(seed,JSON.stringify({seconds:result.seconds,parks:parks.map(p=>({style:p.algorithm,area:Math.round(p.area),gates:p.entrances.length,clear:p.entrances.filter(g=>g.robotAccessible).length,destinations:p.destinations.length,accessible:p.destinations.filter(d=>d.robotAccessible).length,fixtures:p.furnitureCount})),invalid:final.validation.invalidPolygons,overlap:final.validation.overlappingSurfaces}));
}
