import fs from 'node:fs/promises';
import path from 'node:path';
import * as jstsModule from 'jsts';
import { cleanArea, intersection, line, polygons, subtract, union, write } from '../../src/engine/geometry/geometry.js';
import { architecturalOverlayPrimitives, ARCHITECTURAL_OVERLAY_VERSION, ACTIVITY_OVERLAY_VERSION } from '../../src/viewer/plaza-architectural-overlay.js';
import { createPlazaPdf } from '../../src/exporters/plazas/plaza-contact-sheets.js';

const [sourceFile,replayFile,directory]=process.argv.slice(2);
if(!directory)throw new Error('Usage: node scripts/replay/render-activity-replay-pdfs.mjs <reference-plazas.json> <replay.json> <output-dir>');
const jsts=jstsModule.default??jstsModule,reader=new jsts.io.GeoJSONReader();
const read=geometry=>reader.read(geometry);
const source=JSON.parse(await fs.readFile(sourceFile,'utf8'));
const replay=JSON.parse(await fs.readFile(replayFile,'utf8'));
const sourceById=new Map(source.plazas.map(plaza=>[plaza.id,plaza]));
const radius=source.metadata.robot.requiredClearanceMeters/2;
const surfaceNames=['pedestrian','plaza','coastalSidewalk','parkSidewalk','drivewayCrossing'];
await fs.mkdir(directory,{recursive:true});

function replayPage(site,variant) {
  const original=sourceById.get(site.id), data=site[variant], plan=data.plan;
  const fixture=data.furniture.map((item,index)=>({...item,id:site.id+'-local-'+index,belongsToPlaza:true,
    bearingRadians:item.bearing,physicalFootprint:item.geometry,occupiedUseFootprint:item.occupiedGeometry,
    robotClearanceFootprint:write(read(item.occupiedGeometry).buffer(radius))}));
  const street=original.furniture.filter(item=>!item.belongsToPlaza&&item.context!=='plaza');
  const obstacles=union([...fixture,...street].map(item=>read(item.occupiedUseFootprint??item.physicalFootprint)));
  const afterSurfaces={...original.beforeSurfaces};
  // These are the same reconstructed classified ground layers used for the
  // local comparison. Other plazas' furniture is absent from both variants.
  for(const key of surfaceNames)if(afterSurfaces[key])afterSurfaces[key]=write(cleanArea(subtract(read(afterSurfaces[key]),obstacles)));
  const local=cleanArea(intersection(read(original.boundary).buffer(4),union(surfaceNames.filter(key=>afterSurfaces[key]).map(key=>read(afterSurfaces[key])))));
  const robotCenterComponents=polygons(local.buffer(-radius)).map((part,i)=>({id:i+1,geometry:write(part)}));
  const design={plazaId:original.plazaId,archetype:data.archetype,morphology:plan.morphology,architectural:plan,
    composition:{score:{total:data.score}},circulationRoutes:plan.sharedPaths,
    zones:{circulation:write(union(plan.sharedPaths.map(route=>line(route).buffer(plan.routeWidth/2)))),openSpace:write(union(plan.namedVoids.map(zone=>read(zone.geometry))))}};
  return {...original,archetype:data.archetype,design,afterSurfaces,robotCenterComponents,furniture:[...street,...fixture],
    visualDiagnostics:{primitives:architecturalOverlayPrimitives(design)}};
}

for(const variant of ['baseline','architectural']) {
  const activity=variant==='architectural', label=activity?'activity-programming':'rooms-rails-bays';
  const metadata={...source.metadata,experimentVersion:activity?'rooms-rails-bays-activity-v1':'rooms-rails-bays-v1',
    visualDiagnostics:{version:activity?ACTIVITY_OVERLAY_VERSION:ARCHITECTURAL_OVERLAY_VERSION},
    replayNote:'Paired local replay / '+label+' / local clearance; neighboring plaza furniture omitted'};
  const plazas=replay.result.filter(site=>site[variant].plan).map(site=>replayPage(site,variant));
  const pdf=await createPlazaPdf({metadata,plazaCount:plazas.length,plazas});
  await fs.writeFile(path.join(directory,label+'-local-replay.pdf'),Buffer.from(await pdf.arrayBuffer()));
  console.log(label+': '+plazas.length+' local replay pages');
}
