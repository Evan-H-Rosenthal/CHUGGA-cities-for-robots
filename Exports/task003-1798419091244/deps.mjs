import fs from 'node:fs';
import {transformSync} from 'esbuild';
const s=fs.readFileSync('src/city/semantics/index.js','utf8');
const imports=[...s.matchAll(/import\s*\{([^}]+)\}\s*from '(.+)';/g)].map(m=>[m[2],m[1].split(',').map(k=>k.trim()).filter(Boolean)]);
const slices=s.split('\n');
const helpers=['areaRegions','masked','maskedSequential','validateSurfaces','resolveOpenSpace','replaceLandlockedBuildings'];
const main=slices.slice(125,317).join('\n');
const blocks=[main,slices.slice(317,476).join('\n')+'\n'+slices.slice(711,715).join('\n')+'\n}',slices.slice(476,618).join('\n')+'\n'+slices.slice(709,711).join('\n'),slices.slice(618,709).join('\n')];
const declarations=blocks.map((block,i)=>{
 const indent=' '.repeat(i*2+2);
 const names=Array.from(block.matchAll(new RegExp('^'+indent+'(?:const|let|function) +([\\w$]+|\\{[^}]+\\})','gm')),m=>m[1]).flatMap(n=>n.replace(/[{}]/g,'').split(',').map(x=>x.trim().split(':').at(-1).trim()));
 return i?names:[...names,'city',...main.split('{')[1].split('}')[0].split(',').map(k=>k.trim().split('=')[0].trim())];
});
const names=declarations.flat().concat(helpers,imports.flatMap(x=>x[1]));
const used=blocks.map((block,i)=>{
 if(!i)return [];
 const result=transformSync('export '+block.trim(),{minifyIdentifiers:true}).code;
 return [...new Set(result.match(/(?<!\.)\b[A-Za-z_$][\w$]*\b/g))].filter(k=>names.includes(k));
});
for(let i=1;i<=3;i++)console.log(i, declarations.map(d=>used[i].filter(x=>d.includes(x))),used[i].filter(x=>helpers.includes(x)));
fs.writeFileSync(new URL('deps.json',import.meta.url),JSON.stringify({imports,declarations,used,helpers}));
