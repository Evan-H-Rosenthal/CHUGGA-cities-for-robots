import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const upstreamRoot=process.env.CHUGGA_PARK_UPSTREAMS??join(homedir(),'AppData','Local','Temp','chugga-park-upstreams');
const adapter=fileURLToPath(new URL('./park-green-adapter.py',import.meta.url));
const hosts={
  ParkManager:{port:18766,file:join(upstreamRoot,'ParkManager','tests','PlazaBatch','bin','Release','net8.0','PlazaBatch.dll'),cwd:join(upstreamRoot,'ParkManager'),args:['--serve','18766'],endpoint:'/api/plan'},
  PlaceMaker:{port:15123,file:join(upstreamRoot,'PlaceMaker','UI','mock','host','bin','Release','net9.0','Placemaker.MockHost.dll'),cwd:join(upstreamRoot,'PlaceMaker'),args:['--port','15123','--root',join(upstreamRoot,'PlaceMaker','UI','mock')],endpoint:'/api/compose'},
};
const instances=new Map();
export function stopUpstreams(){for(const child of instances.values())child.kill();instances.clear();}
process.once('exit',stopUpstreams);
function hash(seed){const numeric=Number(seed);if(String(seed).trim()&&Number.isInteger(numeric)&&numeric>=1&&numeric<=2147483647)return numeric;let h=2166136261;for(const c of String(seed))h=Math.imul(h^c.charCodeAt(0),16777619);return (h>>>0)%2147483646+1;}
async function startHost(name){
  const host=hosts[name];
  if(!existsSync(host.file))throw Error(name+' upstream build missing. Run scripts/setup-park-engines.ps1.');
  if(!instances.has(name)){
    try{await fetch('http://127.0.0.1:'+host.port+'/');return host;}catch{}
    const child=spawn('dotnet',[host.file,...host.args],{cwd:host.cwd,windowsHide:true,stdio:['ignore','ignore','pipe']});
    instances.set(name,child);let diagnostic='';
    child.stderr.on('data',data=>diagnostic+=data.toString().slice(-800));
    child.on('exit',()=>{instances.delete(name);});child.on('error',()=>instances.delete(name));
    for(let i=0;i<100;i++){
      if(child.exitCode!==null)throw Error(name+' host exited: '+diagnostic);
      try{await fetch('http://127.0.0.1:'+host.port+'/');return host;}catch{await new Promise(r=>setTimeout(r,100));}
    }
    throw Error(name+' host did not start.');
  }
  return host;
}
export async function invokeUpstream(name,site,seed){
  const ring=site.boundary.coordinates[0].slice(0,-1),number=hash(seed);
  if(name==='Green Spaces'){
    if(!existsSync(join(upstreamRoot,'GreenSpaces','layoutmethods','greenspace','main.py')))throw Error('Green Spaces upstream missing. Run scripts/setup-park-engines.ps1.');
    return await new Promise((resolve,reject)=>{
      const child=spawn('python',[adapter,upstreamRoot],{windowsHide:true,stdio:['pipe','pipe','pipe']});let output='',errors='';
      const timer=setTimeout(()=>{child.kill();reject(Error('Green Spaces exceeded five minutes running its original generation pipeline.'));},300000);
      child.stdout.on('data',chunk=>output+=chunk);child.stderr.on('data',chunk=>errors=(errors+chunk).slice(-4000));
      child.on('error',error=>{clearTimeout(timer);reject(error);});
      child.on('close',code=>{clearTimeout(timer);if(code!==0)reject(Error('Green Spaces: '+errors));else try{resolve(JSON.parse(output));}catch(error){reject(Error('Invalid Green Spaces output: '+error.message));}});
      child.stdin.end(JSON.stringify({ring,seed:number}));
    });
  }
  const host=await startHost(name);
  let body;
  if(name==='ParkManager'){
    body={polygon:ring.map(([x,y])=>({x,y})),entrances:site.entrances.map(([x,y])=>({x,y})),seed:number,pathType:0,enabledMask:0x3f,lakeEnabled:true};
  }else{
    const catalog=await (await fetch('http://127.0.0.1:'+host.port+'/api/catalog')).json();
    const park=catalog.layers.find(layer=>layer.id==='park');
    // Use the real advertised feature definitions and presets, including the
    // ordinary default children and the optional fountain and pond features.
    const children=park.features.filter(f=>f.defaultOn||['fountain','pond'].includes(f.layer)).map((f,i)=>({
      layer:f.layer,target:f.target,seed:(number+i+1)>>>0,values:f.preset??{}
    }));
    body={recipe:{layer:'park',seed:number,markers:site.entrances.map(p=>({kind:'entrance',p})),values:park.defaults,children},ring};
  }
  const response=await fetch('http://127.0.0.1:'+host.port+host.endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  if(!response.ok)throw Error(name+' returned '+response.status);
  const result=await response.json();if(result.error)throw Error(result.error);return result;
}
export function parkUpstreamsPlugin(){
  function configure(server){
    server.middlewares.use('/api/park-lab',async(req,res)=>{
      res.setHeader('Content-Type','application/json');
      if(req.method!=='POST'){res.statusCode=405;res.end(JSON.stringify({error:'POST required'}));return;}
      try{
        let input='';for await(const chunk of req){input+=chunk;if(input.length>2000000)throw Error('Park input too large.');}
        const {algorithm,site,seed}=JSON.parse(input);
        if(!['Green Spaces','PlaceMaker','ParkManager'].includes(algorithm))throw Error('Unknown upstream algorithm.');
        res.end(JSON.stringify(await invokeUpstream(algorithm,site,seed)));
      }catch(error){res.statusCode=500;res.end(JSON.stringify({error:error.message}));}
    });
    server.httpServer?.once('close',stopUpstreams);
  }
  return {name:'park-upstream-engines',configureServer:configure,configurePreviewServer:configure};
}
