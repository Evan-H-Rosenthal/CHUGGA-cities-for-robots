import fs from 'node:fs';
import {readGeometry, surfaceBand,intersection,polygon,write} from '../../src/engine/geometry/geometry.js';
import {detectCorridors} from '../../src/engine/roads/corridor-conflicts.js';
import {geometryPath} from '../../src/exporters/parks/large-park-diagrams.js';

import {corridorAtlas} from '../../src/exporters/roads/corridor-atlas.js';
const source=process.argv[2]??'Workspace/Surface';
const destination=process.argv[3]??'Workspace/CorridorBaseline';
const root=source;
for(const seed of fs.readdirSync(root).filter(n=>/^\d+$/.test(n))){
  const network=JSON.parse(fs.readFileSync(root+'/'+seed+'/roads.json'));
  const bounds=polygon([[0,0],[network.width,0],[network.width,network.height],[0,network.height]]);
  const live=network.roadRefinement?.corridors;
  const profiles=network.laneLayout.configurations.map(({id,kind,width,left,right,centerline,radialConfiguration})=>{
    const shape=readGeometry(centerline);
    return {id,kind,width,left,right,shape,radialConfiguration,pavement:intersection(surfaceBand(shape,left,right),bounds)};
  });
  const before=live?.before??detectCorridors(profiles,[...network.junctions,...network.networkConnections.filter(j=>!j.trafficJunction)]);
  const report=live?.after??before;
  const roads=profiles,repairs=live?.repairs??[];
  const dir=destination+'/'+seed;
  fs.mkdirSync(dir,{recursive:true});
  if(live)fs.writeFileSync(dir+'/corridor-atlas.svg',corridorAtlas(live));
  fs.writeFileSync(dir+'/conflicts.json',JSON.stringify({seed,...report,repairs,baseline:before.counts}));
  for(const [i,c] of report.conflicts.entries()){
    const [x,y]=c.at;
    const extent=Math.max(40,...c.geometry.coordinates[0].map(pt=>Math.hypot(pt[0]-x,pt[1]-y)+8));
    const layers=roads.filter(p=>p.shape.distance(readGeometry(c.geometry))<28).map(p=>
      '<path fill-rule="evenodd" fill="'+(c.roads.includes(p.id)?'#889baa':'#dadada')+'" d="'+geometryPath(write(p.pavement))+'"/><path fill="none" stroke="#fff" stroke-width=".25" d="'+geometryPath(write(p.shape))+'"/>').join('');
    fs.writeFileSync(dir+'/'+i+'.svg','<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+[x-extent,y-extent,extent*2,extent*2].join(' ')+'" width="900" height="900">'+layers+'<path d="'+geometryPath(c.geometry)+'" fill="'+(c.kind==='clearance'?'#ffb300':'#ee2255')+'"  opacity=".8"/><text x="'+(x-38)+'" y="'+(y-35)+'" font-size="2.1">'+c.kind+' '+c.roads.join(' / ')+'</text></svg>');
  }
  const total=scan=>scan.conflicts.reduce((s,c)=>s+c.overlapArea,0);
  console.log(seed,before.counts,report.counts,[total(before),total(report)].map(v=>v.toFixed(2)),repairs.map(r=>r.method));
  if(live)console.log('seams',network.roadRefinement.surface.seamFailures,'components',network.roadRefinement.before.components,network.roadRefinement.after.components);
}
