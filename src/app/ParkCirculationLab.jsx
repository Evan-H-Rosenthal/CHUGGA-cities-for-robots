import React,{useEffect,useRef,useState} from 'react';
import { algorithms, newSeed, generateShape, generateEntrances, initialSite } from '../../experiments/park-lab/park-circulation-lab.js';
import { normalizeUpstream } from '../contracts/parks/park-upstream-format.js';
import {geometryPath} from '../exporters/parks/large-park-diagrams.js';
import {readGeometry,write,union,polygon} from '../engine/geometry/geometry.js';

const terrainColor=type=>/water|pond|lake/.test(type)?'#a5d6ef':/garden|flower|plant/.test(type)?'#9ab886':/sand|earth|gravel/.test(type)?'#dac7a8':/pav|concrete|plaza|tile/.test(type)?'#e9e2d5':'#b9d6a1';
function Feature({item}){
  const {type,at,radius=0.5,rotation=0,width,height}=item;
  if(type==='fenceLine')return <polyline points={item.points.map(p=>p.join(',')).join(' ')} fill="none" stroke="#726550" strokeWidth=".25"/>;
  if(!at?.every(Number.isFinite))return null;
  const [x,y]=at,r=Math.max(.14,Number.isFinite(radius)?radius:.5);
  if(/tree/.test(type))return <g><circle cx={x} cy={y} r={r} fill="#588c55" fillOpacity=".42" stroke="#44774c" strokeWidth=".15"/><circle cx={x} cy={y} r=".19" fill="#715d44"/></g>;
  if(/bush|shrub|plant|flower/.test(type))return <circle cx={x} cy={y} r={r} fill="#7e9f59" stroke="#537147" strokeWidth=".13"/>;
  if(/water|fountain/.test(type))return <circle cx={x} cy={y} r={r} fill="#91c6e1" stroke="#7196a7" strokeWidth=".25"/>;
  if(/animal/.test(type))return <circle cx={x} cy={y} r=".24" fill="#a28c68"/>;
  if(/bench/.test(type))return <rect x={x-(width??1.6)/2} y={y-(height??.55)/2} width={width??1.6} height={height??.55} rx=".07" fill="#8b633d" stroke="#624b35" strokeWidth=".1" transform={'rotate('+rotation*180/Math.PI+' '+x+' '+y+')'}/>;
  if(/lamp|light|bin|bollard/.test(type))return <circle cx={x} cy={y} r={Math.min(r,.42)} fill={/lamp|light/.test(type)?'#d9ae60':'#505d52'} stroke="#594b38" strokeWidth=".1"/>;
  return <rect x={x-(width??r*2)/2} y={y-(height??r*2)/2} width={width??r*2} height={height??r*2} rx=".15" fill="#b6a28a" stroke="#706651" strokeWidth=".12" transform={'rotate('+rotation*180/Math.PI+' '+x+' '+y+')'}/>;
}
function ParkMap({site,plan,busy,onShapeChange}){
  const drag=useRef(null);
  const [dragView,setDragView]=useState(null);
  const shape=readGeometry(site.boundary),bounds=shape.getEnvelopeInternal(),x=bounds.getMinX()-8,y=bounds.getMinY()-8,w=bounds.getWidth()+16,h=bounds.getHeight()+16;
  const sidewalks=plan?.sidewalk??write(shape.buffer(2.3).difference(shape));
  const combined=plan?write(union([readGeometry(sidewalks),readGeometry(plan.paths)])):sidewalks;
  const bar=w>100?20:10;
  const vertices=site.boundary.coordinates[0].slice(0,-1);
  function mapPoint(event,svg){
    return new DOMPoint(event.clientX,event.clientY).matrixTransform(svg.getScreenCTM().inverse());
  }
  function beginDrag(event,index){
    if(busy||event.button!==0)return;
    const svg=event.currentTarget.ownerSVGElement;
    const start=mapPoint(event,svg);
    // Save each gate's edge and fractional position so it follows the moving edge.
    const gates=site.entrances.map(gate=>{
      let best=null,distance=Infinity;
      vertices.forEach((a,i)=>{
        const b=vertices[(i+1)%vertices.length],dx=b[0]-a[0],dy=b[1]-a[1];
        const t=Math.max(0,Math.min(1,((gate[0]-a[0])*dx+(gate[1]-a[1])*dy)/(dx*dx+dy*dy)));
        const d=Math.hypot(gate[0]-a[0]-t*dx,gate[1]-a[1]-t*dy);
        if(d<distance){distance=d;best={i,t};}
      });
      return best;
    });
    drag.current={index,vertices,gates,start,svg,pointer:event.pointerId};
    setDragView([x,y,w,h].join(' '));
    svg.setPointerCapture(event.pointerId);
    event.preventDefault();
  }
  function moveDrag(event){
    const d=drag.current;
    if(!d||d.pointer!==event.pointerId)return;
    const at=mapPoint(event,d.svg);
    const next=d.vertices.map((v,i)=>i===d.index?[v[0]+at.x-d.start.x,v[1]+at.y-d.start.y]:v);
    const shape=polygon(next);
    if(shape.isEmpty()||!shape.isValid()||shape.getArea()<10)return;
    const entrances=d.gates.map(({i,t})=>next[i].map((v,k)=>v+(next[(i+1)%next.length][k]-v)*t));
    onShapeChange({boundary:write(shape),entrances});
  }
  function endDrag(){
    drag.current=null;
    setDragView(null);
  }
  return <svg className="park-lab-map" viewBox={dragView??[x,y,w,h].join(' ')} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag} onLostPointerCapture={endDrag} role="img" aria-label="Park layout">
    <path d={geometryPath(site.boundary)} fill="#bad5a5" fillRule="evenodd"/>
    {plan?.terrain?.map((region,i)=><path key={i} d={geometryPath(region.geometry)} fill={terrainColor(region.kind)} fillRule="evenodd"/>)}
    <path d={geometryPath(combined)} fill="#f1eee6" stroke="#aaa89c" strokeWidth=".18" fillRule="evenodd"/>
    {plan?.features.map((f,i)=><Feature key={i} item={f}/>)}
    {site.entrances.map(([gx,gy],i)=><g key={i}><circle cx={gx} cy={gy} r=".8" fill="#ce7845" stroke="#fff" strokeWidth=".15"/></g>)}
    {!busy&&vertices.map(([vx,vy],i)=><circle key={i} cx={vx} cy={vy} r={vertices.length>40?.55:1.15} className="park-vertex-handle" onPointerDown={event=>beginDrag(event,i)}/>)}
    <path d={'M'+(x+2)+' '+(y+h-3)+'h'+bar} stroke="#30392e" strokeWidth=".6"/><text x={x+2} y={y+h-4} fontSize="2" fill="#30392e">{bar} m</text>
  </svg>;
}
export default function ParkCirculationLab(){
  const [seed,setSeed]=useState(''),[vertices,setVertices]=useState('4'),[entranceCount,setEntranceCount]=useState('4'),[algorithm,setAlgorithm]=useState('ProbableTrain');
  const [site,setSite]=useState(initialSite),[plan,setPlan]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const worker=useRef(null),abort=useRef(null),nonce=useRef(0);
  useEffect(()=>()=>{worker.current?.terminate();abort.current?.abort();},[]);
  function reroll(){setSeed(newSeed());}
  function shape(){
    try{const boundary=generateShape(vertices,(seed||newSeed())+':shape:'+(++nonce.current));const entrances=generateEntrances(boundary,Number(entranceCount),(seed||newSeed())+':gates:'+nonce.current);setSite({boundary,entrances});setPlan(null);setError('');}catch(e){setError(e.message);}
  }
  function entrances(){
    try{setSite(s=>({...s,entrances:generateEntrances(s.boundary,Number(entranceCount),(seed||newSeed())+':gates:'+(++nonce.current))}));setPlan(null);setError('');}catch(e){setError(e.message);}
  }
  async function generate(){
    setBusy(true);setError('');setPlan(null);
    const actualSeed=seed.trim()||newSeed();if(!seed.trim())setSeed(actualSeed);
    if(['ProbableTrain','Cells'].includes(algorithm)){
      const w=new Worker(new URL('../workers/park-circulation-lab.worker.js',import.meta.url),{type:'module'});worker.current=w;
      w.onmessage=({data})=>{if(data.error)setError(data.error);else setPlan(data.result);w.terminate();worker.current=null;setBusy(false);};
      w.onerror=e=>{setError(e.message);w.terminate();setBusy(false);};w.postMessage({site,seed:actualSeed,algorithm});
    }else{
      const controller=new AbortController();abort.current=controller;
      try{const response=await fetch(import.meta.env.BASE_URL+'api/park-lab',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({site,seed:actualSeed,algorithm}),signal:controller.signal});const data=await response.json();if(!response.ok||data.error)throw Error(data.error??response.statusText);setPlan(normalizeUpstream(site,algorithm,actualSeed,data));}
      catch(e){if(e.name!=='AbortError')setError(e.message);}
      finally{setBusy(false);}
    }
  }
  return <section className="park-lab">
    <div className="lab-controls">
      <label>Seed<input value={seed} disabled={busy} onChange={e=>setSeed(e.target.value)}/></label><button onClick={reroll} disabled={busy}>Reroll</button>
      <label>Number of vertices<input type="number" min="3" placeholder="Circular blob" value={vertices} onChange={e=>setVertices(e.target.value)} disabled={busy}/></label><button onClick={shape} disabled={busy||vertices!==''&&Number(vertices)<3}>Generate shape</button>
      <label>Number of entrances<input type="number" min="1" max="20" value={entranceCount} onChange={e=>setEntranceCount(e.target.value)} disabled={busy}/></label><button onClick={entrances} disabled={busy||!(Number(entranceCount)>=1&&Number(entranceCount)<=20)}>Generate entrances</button>
      <label>Algorithm<select value={algorithm} disabled={busy} onChange={e=>{setAlgorithm(e.target.value);setPlan(null);setError('');}}>{algorithms.map(name=><option key={name}>{name}</option>)}</select></label>
      <button disabled={busy} onClick={generate}>Generate</button>{busy&&<span role="status">Generating…</span>}{error&&<span role="alert">{error}</span>}
    </div>
    <ParkMap site={site} plan={plan} busy={busy} onShapeChange={next=>{setSite(next);setPlan(null);setError('');}}/>
    <footer className="lab-notices"><a href={import.meta.env.BASE_URL+'vendor/mapgenerator/NOTICE.md'}>Generator attribution</a> · <a href={import.meta.env.BASE_URL+'vendor/mapgenerator/source.tar.gz'} download>ProbableTrain source</a> · <a href="https://github.com/Shao-Kui/3DScenePlatform">Green Spaces</a> · <a href="https://github.com/jackwrichards/placemaker">PlaceMaker</a> · <a href="https://github.com/tomkpunkt/ParkManager">ParkManager</a></footer>
  </section>;
}
