import React,{useEffect,useRef,useState} from 'react';
import { fixtures, labDefaults, readParkExport } from './city/park-circulation-lab.js';
import {titles,planMarkup,comparisonSvg} from './city/park-lab-diagrams.js';
import { robotDefaults,robotFields } from './city/semantics/robot.js';

const controls=[['noiseSize','Noise scale (m)',5,100,1],['noiseAngle','Noise rotation (°)',0,120,1],['rotation','Grid orientation (°)',-180,180,1],['spacing','Primary spacing (m)',8,65,1],['secondarySpacing','Secondary spacing (m)',5,50,1],['width','Primary width (m)',1.4,6,0.1],['secondaryWidth','Secondary width (m)',1.2,5,0.1]];
function download(name,contents,type){const url=URL.createObjectURL(new Blob([contents],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
export default function ParkCirculationLab(){
  const [sites,setSites]=useState(fixtures),[selected,setSelected]=useState(0),[seed,setSeed]=useState('42'),[settings,setSettings]=useState(labDefaults),[robot,setRobot]=useState(robotDefaults);
  const [results,setResults]=useState({}),[running,setRunning]=useState(''),[error,setError]=useState('');
  const worker=useRef(null),site=sites[selected];
  useEffect(()=>()=>worker.current?.terminate(),[]);
  function changeSite(index){setSelected(index);setResults({});setError('');}
  async function load(event){if(!event.target.files?.length)return;try{const imported=readParkExport(JSON.parse(await event.target.files[0].text()));setSites(imported);changeSite(0);}catch(e){setError(e.message);}event.target.value='';}
  function run(variants){
    setError('');const pending=[...variants];const w=new Worker(new URL('./city/park-circulation-lab.worker.js',import.meta.url),{type:'module'});worker.current=w;
    const actualSeed=seed.trim()||String(crypto.getRandomValues(new Uint32Array(1))[0]);
    if(!seed.trim())setSeed(actualSeed);
    function next(){const variant=pending.shift();if(!variant){w.terminate();worker.current=null;setRunning('');return;}setRunning(titles[variant]);w.postMessage({site,seed:actualSeed,settings,robot,variant});}
    w.onmessage=({data})=>{if(data.error)setError(data.error);else setResults(old=>({...old,[data.result.variant]:data.result}));next();};
    w.onerror=e=>{setError(e.message);setRunning('');w.terminate();};next();
  }
  const shown=Object.entries(titles);
  function exportPlans(){
    const svg=comparisonSvg(site,results);
    download('park-circulation-comparison.svg',svg,'image/svg+xml');download('park-circulation-comparison.json',JSON.stringify({schema:'chugga-park-lab/1',site,results},null,2),'application/json');
  }
  return <section className="park-lab">
    <div className="lab-controls">
      <label>Park<select disabled={!!running} value={selected} onChange={e=>changeSite(+e.target.value)}>{sites.map((s,i)=><option key={i} value={i}>{s.id}</option>)}</select></label>
      <label>Load park JSON<input type="file" accept=".json,application/json" disabled={!!running} onChange={load}/></label>
      <button disabled={!!running} onClick={()=>{setSites(fixtures);changeSite(0);}}>Synthetic parks</button>
      <label>Lab seed<input value={seed} disabled={!!running} onChange={e=>setSeed(e.target.value)}/></label>
      {controls.map(([key,label,min,max,step])=><label key={key}>{label}<input type="number" min={min} max={max} step={step} value={settings[key]} disabled={!!running} onChange={e=>setSettings(s=>({...s,[key]:Math.max(min,Math.min(max,+e.target.value))}))}/></label>)}
      {['water','openLandscape'].map(key=><label key={key}><input type="checkbox" checked={settings[key]} disabled={!!running} onChange={e=>setSettings(s=>({...s,[key]:e.target.checked}))}/>{key==='water'?'Constrained water':'Protected open landscape'}</label>)}
      <details><summary>Robot dimensions (m)</summary>{robotFields.map(f=><label key={f.key}>{f.label}<input type="number" min={f.min} max={f.max} step=".01" value={robot[f.key]} disabled={!!running} onChange={e=>setRobot(r=>({...r,[f.key]:Math.max(f.min,Math.min(f.max,+e.target.value))}))}/></label>)}</details>
      <button disabled={!!running} onClick={()=>run(['original','constrained'])}>Compare both</button><button disabled={!!running||!Object.keys(results).length} onClick={exportPlans}>Export comparison</button>
      {running&&<span role="status">Generating {running}…</span>}{error&&<span role="alert">{error}</span>}
    </div>
    <div className="lab-panels">{shown.map(([key,title])=>{const result=results[key],plan=planMarkup(site,result),d=result?.diagnostics;return <article key={key}>
      <header><strong>{title}</strong><button disabled={!!running} onClick={()=>run([key])}>Generate</button></header>
      <svg role="img" aria-label={title} viewBox={plan.viewBox} dangerouslySetInnerHTML={{__html:plan.markup}}/>
      {d&&<div className="lab-metrics"><span>{Math.round(d.generationMs)} ms</span><span>{Math.round(d.pathDensity)} m/ha</span><span>{d.graphComponents} graph components</span><span>{d.robotComponents} robot components</span><span>{(100*d.largestRobotComponentShare).toFixed(0)}% largest robot component</span><span>{d.cycles} cycles</span><span>{d.accessibleGates.length}/{site.entrances.length} robot gates</span><span>{d.regionCount} regions</span><span>{Math.round(d.largestRegion)} m² largest region</span><span>{(d.pathSurfaceShare*100).toFixed(1)}% path coverage</span><span>{Object.entries(d.lengths).map(([k,v])=>k+' '+Math.round(v)+' m').join(' · ')}</span></div>}
    </article>;})}</div>
  <footer className="lab-notices">MapGenerator by ProbableTrain and contributors · <a href={import.meta.env.BASE_URL+'vendor/mapgenerator/COPYING.LESSER'}>LGPL-3.0-only</a> · <a href={import.meta.env.BASE_URL+'vendor/mapgenerator/NOTICE.md'}>Notices and rebuild</a> · <a href={import.meta.env.BASE_URL+'vendor/mapgenerator/source.tar.gz'} download>Engine source</a> · <a href={import.meta.env.BASE_URL+'semantic-geometry-notices.txt'}>Application dependency notices</a></footer>
  </section>;
}
