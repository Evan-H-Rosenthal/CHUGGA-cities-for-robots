import fs from 'node:fs/promises';
import path from 'node:path';
import * as jstsModule from 'jsts';
import { point, polygons, spatialIndex, union } from '../../src/engine/geometry/geometry.js';

const directory=process.argv[2];
if(!directory)throw new Error('Usage: node scripts/audit/audit-activity-plaza-pair.mjs <seed comparison directory>');
const jsts=jstsModule.default??jstsModule, reader=new jsts.io.GeoJSONReader();
const read=geometry=>reader.read(geometry);
const load=label=>fs.readFile(path.join(directory,label,'plazas.json'),'utf8').then(JSON.parse);
const [baseline,activity]=await Promise.all([load('rooms-rails-bays'),load('activity-programming')]);
const nextById=new Map(activity.plazas.map(plaza=>[plaza.id,plaza]));

function componentLookup(plaza,radius) {
  if(radius==='robot') {
    const find=spatialIndex(plaza.robotCenterComponents.map(component=>({id:component.id,shape:read(component.geometry)})),entry=>entry.shape);
    return at=>find(point(at)).find(entry=>entry.shape.covers(point(at)))?.id??null;
  }
  // This is a local pedestrian-center estimate. The crop can shorten global
  // connections, so only actual previously reachable local pairs are tested.
  const walk=union(['pedestrian','coastalSidewalk','parkSidewalk','parkPath','plaza','crossing','drivewayCrossing'].filter(key=>plaza.afterSurfaces[key]).map(key=>read(plaza.afterSurfaces[key])));
  const parts=polygons(walk.buffer(-radius)).map((shape,i)=>({id:i,shape}));
  const find=spatialIndex(parts,entry=>entry.shape);
  return at=>find(point(at)).find(entry=>entry.shape.covers(point(at)))?.id??null;
}
const changes=[];
for(const old of baseline.plazas.filter(plaza=>plaza.design?.architectural)) {
  const next=nextById.get(old.id);
  const terminals=old.design.architectural.terminals;
  const navigation=['robot',0.75].map(radius=>{
    const from=componentLookup(old,radius),to=componentLookup(next,radius);
    const pre=terminals.map(terminal=>from(terminal.at)),post=terminals.map(terminal=>to(terminal.at));
    let priorPairs=0,lostPairs=0,priorTerminals=0,lostTerminals=0;
    for(let i=0;i<pre.length;i++)if(pre[i]!==null){
      priorTerminals++;if(post[i]===null)lostTerminals++;
      for(let j=0;j<i;j++)if(pre[i]===pre[j]){priorPairs++;if(post[i]===null||post[i]!==post[j])lostPairs++;}
    }
    return {radius,priorPairs,lostPairs,priorTerminals,lostTerminals};
  });
  changes.push({plazaId:old.id,navigation});
}
const summarize=radius=>changes.reduce((sum,site)=>{
  const record=site.navigation.find(record=>record.radius===radius);
  for(const key of ['priorPairs','lostPairs','priorTerminals','lostTerminals'])sum[key]=(sum[key]??0)+record[key];
  return sum;
},{});
const accessibleDoors=dataset=>new Map(dataset.plazas.flatMap(plaza=>plaza.adjacentBuildings.flatMap(building=>building.entrances.map(door=>[building.id+'/'+door.id,door.robotAccessible]))));
const oldDoors=accessibleDoors(baseline),newDoors=accessibleDoors(activity);
const lostDoors=[...oldDoors].filter(([id,accessible])=>accessible&&!newDoors.get(id)).map(([id])=>id);
const audit={seed:baseline.metadata.seed,robot:summarize('robot'),localPedestrian:summarize(0.75),
  priorAccessibleDoors:[...oldDoors.values()].filter(Boolean).length,lostDoors,changes};
await fs.writeFile(path.join(directory,'terminal-connectivity-audit.json'),JSON.stringify(audit,null,2));
console.log(JSON.stringify({...audit,changes:undefined},null,2));
