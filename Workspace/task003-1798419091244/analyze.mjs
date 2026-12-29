import fs from 'node:fs';
import {parseAst} from 'rollup/parseAst';
import {transformSync} from 'esbuild';
const source=fs.readFileSync('src/city/semantics/index.js','utf8');
const ast=parseAst(source);
const functions=[ast.body.find(n=>n.declaration?.id?.name==='createPedestrianStages').declaration];
for(const name of ['buildingsStage','groundStage','furnitureStage'])functions.push(functions.at(-1).body.body.find(n=>n.id?.name===name));
function bindings(n){
 if(!n)return [];
 if(n.type==='Identifier')return [n.name];
 if(n.type==='AssignmentPattern')return bindings(n.left);
 if(n.type==='ObjectPattern')return n.properties.flatMap(p=>bindings(p.value));
 if(n.type==='ArrayPattern')return n.elements.flatMap(bindings);
 throw Error(n.type)
}
const locals=functions.map(fn=>[...fn.params.flatMap(bindings),...fn.body.body.flatMap(n=>n.declarations?.flatMap(d=>bindings(d.id))??bindings(n.id))]);
const imports=ast.body.filter(n=>n.type==='ImportDeclaration').map(n=>[n.source.value,n.specifiers.map(x=>x.local.name)]);
const helpers=ast.body.filter(n=>n.type==='FunctionDeclaration');
const body=n=>source.slice(n.start,n.end);
const used=fn=>{
 const js=transformSync('export '+fn,{minifyIdentifiers:true,treeShaking:false}).code;
 const set=new Set();
 function walk(n){
 if(!n||typeof n!=='object')return;
 if(n.type==='Identifier')set.add(n.name);
 for(const [key,v] of Object.entries(n)){
 if(key==='property'&&!n.computed||key==='key'&&!n.computed)continue;
 if(Array.isArray(v))v.forEach(walk);else walk(v)
 }
 }
 walk(parseAst(js));return [...set];
}
const names=functions.map((fn,i)=>used(functions[i+1]?source.slice(fn.start,functions[i+1].start)+'}':body(fn)));
for(let i=1;i<=3;i++)console.log(i,names[i].filter(x=>!imports.flatMap(a=>a[1]).includes(x)&&!helpers.some(h=>h.id.name===x)&&!['Object','Array','Set','Map','Math','Error','undefined','Number'].includes(x)).join(' '));
console.log(helpers.map(h=>[h.id.name,names.map(a=>a.includes(h.id.name))]));
fs.writeFileSync(new URL('spec.json',import.meta.url),JSON.stringify({locals,imports,names,helpers:helpers.map(h=>[h.id.name,used(body(h))])}));
