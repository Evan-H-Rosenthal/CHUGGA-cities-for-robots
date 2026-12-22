import React, { useId } from 'react';
import { geometryPath } from './PedestrianSemanticsMap.jsx';
import { Footprint } from './Footprint.jsx';
import { parkFacilityColors as facilityColors, parkPathColors as pathColors } from './city/large-park-diagrams.js';

export function LargeParkMap({parks,diagnostics,rejected}) {
  const clipId=useId();
  if(!parks?.length)return null;
  return <g className="mg-large-parks" pointerEvents="none">{parks.map(park=><g key={park.id}>
    {!park.actualPedestrianSurface&&<path d={geometryPath(park.perimeterSidewalk)} fill="#f5efe3" fillRule="evenodd" />}
    <path d={geometryPath(park.actualPedestrianSurface??park.pedestrianSurface)} fill="#f5efe3" fillRule="evenodd" />
    <clipPath id={clipId+'-'+park.id}><path d={geometryPath(park.actualPedestrianSurface??park.pedestrianSurface)} clipRule="evenodd" /></clipPath>
    <g clipPath={'url(#'+clipId+'-'+park.id+')'}>{park.paths.map(path=><Footprint key={path.id} d={geometryPath(path.geometry)} style={{fill:pathColors[path.kind],stroke:'#899378',strokeWidth:0.15}} />)}</g>
    {park.facilities.map(f=><g key={f.id}>
      <Footprint d={geometryPath(f.geometry)} style={{fill:facilityColors[f.category],stroke:'#666d61',strokeWidth:0.3}}><title>{f.kind}</title></Footprint>
      {f.building&&<Footprint d={geometryPath(f.building.geometry)} style={{fill:f.building.use==='commercial'?'#70a6da':'#968b80',stroke:'#565048',strokeWidth:0.35}} />}
      {f.potentialFence&&<path d={geometryPath(f.potentialFence)} fill="none" stroke="#5e7162" strokeWidth="0.27" strokeDasharray="0.5 0.3" />}
      <circle cx={f.entrance[0]} cy={f.entrance[1]} r="0.43" fill="#86552f" />
    </g>)}
    {park.bridges?.map(bridge=><Footprint key={bridge.id} d={geometryPath(bridge.geometry)} style={{fill:'#d9c8a5',stroke:'#7a6d55',strokeWidth:0.3}} />)}
    {park.entrances.filter(gate=>gate.reconciled!==false).map(gate=><path key={gate.id} d={geometryPath(gate.transition)} fill="#f4edde" fillOpacity="0.88" fillRule="evenodd" />)}
    {rejected&&park.rejections.flatMap((decision,i)=>decision.samples?.map((sample,j)=><path key={i+'-'+j} d={geometryPath(sample.geometry)} fill="none" stroke="#b54338" strokeWidth="0.4" strokeDasharray="1 0.7"><title>{decision.kind} · {sample.reason}</title></path>)??[])}
    {diagnostics&&<g>
      <path d={geometryPath(park.actualRobotCenterSurface??park.robotCenterSurface)} fill="#557ec9" fillOpacity="0.28" fillRule="evenodd" />
      {park.facilities.map(f=><g key={f.id}>
        <path d={geometryPath(f.allocationRegion)} fill="none" stroke="#ad7a29" strokeWidth="0.35" strokeDasharray="1 0.6" />
        <path d={geometryPath(f.interaction.geometry)} fill="#f3ba55" fillOpacity="0.7" fillRule="evenodd" />
        <circle cx={f.access[0]} cy={f.access[1]} r="0.7" fill={f.interaction.robotAccessible?'#235f63':'#b54338'} />
        <text x={f.access[0]} y={f.access[1]-1.2} textAnchor="middle" fontSize="1.65" fill="#243830" stroke="#f5f1e5" strokeWidth="0.28" paintOrder="stroke">{f.kind}</text>
      </g>)}
      {park.paths.map(path=><path key={path.id} d={geometryPath(path.centerline)} stroke={path.kind==='secondary'?'#bd7d29':'#375f9c'} strokeWidth="0.4" fill="none" />)}
      {park.graph.nodes.map(node=><circle key={node.id} cx={node.at[0]} cy={node.at[1]} r="0.35" fill="#254a6d" />)}
      {park.entrances.map(gate=><circle key={gate.id} cx={gate.threshold[0]} cy={gate.threshold[1]} r="0.8" fill={gate.reconciled===false||gate.pedestrianAccessible===false?'#b54338':'#267b53'} />)}
    </g>}
  </g>)}</g>;
}
