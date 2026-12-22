import fs from 'node:fs/promises';
import path from 'node:path';
import * as engine from '../public/vendor/mapgenerator/engine.mjs';
import {generateLabPark,readParkExport,fixtures,labDefaults} from '../src/city/park-circulation-lab.js';
import {comparisonSvg} from '../src/city/park-lab-diagrams.js';
const destination=process.argv[2]??'Exports/Park-Circulation-Lab-Evaluation';
await fs.mkdir(destination,{recursive:true});
const sites=[...fixtures];
for(const entry of await fs.readdir('Exports',{withFileTypes:true}))if(entry.isDirectory()&&entry.name.startsWith('CHUGGA-large-parks-')){
  const data=JSON.parse(await fs.readFile(path.join('Exports',entry.name,'large-park-architecture.json'),'utf8'));
  for(const park of readParkExport(data))sites.push({...park,id:data.seed+'/'+park.id});
}
const records=[];
for(const site of sites){
  const results={};
  for(const variant of ['original','constrained']){
    const result=await generateLabPark(engine,site,'42',variant,{...labDefaults,water:variant==='constrained',openLandscape:variant==='constrained'});
    results[variant]=result;records.push(result);
    console.log(site.id,variant,result.diagnostics.robotComponents,result.diagnostics.accessibleGates.length+'/'+site.entrances.length,Math.round(result.diagnostics.generationMs)+' ms');
  }
  const name=site.id.replace(/[^a-zA-Z0-9_-]/g,'-');
  await fs.writeFile(path.join(destination,name+'.svg'),comparisonSvg(site,results));
}
await fs.writeFile(path.join(destination,'evaluation.json'),JSON.stringify({schema:'chugga-park-lab-evaluation/1',records}));
