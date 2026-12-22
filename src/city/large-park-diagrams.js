export const parkFacilityColors={court:'#e5cc90',sports:'#7badaa',playground:'#dcb48b',service:'#929187',cultural:'#ac9d96',water:'#a8d6ef'};
export const parkPathColors={promenade:'#f4e4c2',primary:'#f5efe3',secondary:'#f6f1e6',connector:'#f7f2e8',scenic:'#ddc9a6'};
export const landscapeRoomColors={meadow:'#c6dfa4',woodland:'#91b68a',waterfront:'#a4c9b7',recreational:'#b7ce9c',civic:'#c8d5ad',commercial:'#dacfae'};
const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[char]));
const trace=(coords,close=false)=>coords?.length?'M'+coords.map(at=>at.join(' ')).join('L')+(close?'Z':''):'';
export function geometryPath(geometry){
  if(!geometry)return '';
  const {type,coordinates}=geometry;
  if(type==='Polygon')return coordinates.map(ring=>trace(ring,true)).join('');
  if(type==='MultiPolygon')return coordinates.flatMap(polygon=>polygon.map(ring=>trace(ring,true))).join('');
  if(type==='LineString')return trace(coordinates);
  if(type==='MultiLineString')return coordinates.map(coords=>trace(coords)).join('');
  return '';
}
const shape=(geometry,fill,stroke='none',width=0,opacity=1,dash='')=>`<path d="${geometryPath(geometry)}" fill="${fill}" fill-rule="evenodd" stroke="${stroke}" stroke-width="${width}" opacity="${opacity}"${dash?` stroke-dasharray="${dash}"`:''}/>`;
const dot=(at,r,color)=>`<circle cx="${at[0]}" cy="${at[1]}" r="${r}" fill="${color}"/>`;
const label=(at,value,size=1.6)=>`<text x="${at[0]}" y="${at[1]}" font-size="${size}" text-anchor="middle" fill="#26352e" stroke="#fff8ed" stroke-width="0.22" paint-order="stroke">${escape(value)}</text>`;

function panel(park,diagnostic,x,y){
  const points=park.boundary.type==='Polygon'?park.boundary.coordinates[0]:park.boundary.coordinates.flatMap(p=>p[0]);
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
  const left=Math.min(...xs)-5,top=Math.min(...ys)-5,w=Math.max(...xs)-left+5,h=Math.max(...ys)-top+5;
  const metricBar=w>100?20:w>50?10:5;
  const content=[shape(park.boundary,'#b9d7a8','#849c73',0.25),shape(park.perimeterSidewalk,'#f5efe3'),shape(park.actualPedestrianSurface??park.pedestrianSurface,'#f5efe3')];
  if(park.landscape)content.push(shape(park.landscape.openLawn,'#c9dda7'),shape(park.landscape.canopyMass,'#7fa472'),shape(park.actualPedestrianSurface??park.pedestrianSurface,'#f5efe3'));
  for(const room of park.rooms??[])content.push(shape(room.landscapeGeometry,landscapeRoomColors[room.role]));
  const clip='park-path-'+park.id+'-'+x+'-'+y;
  content.push(`<clipPath id="${clip}"><path d="${geometryPath(park.actualPedestrianSurface??park.pedestrianSurface)}" clip-rule="evenodd"/></clipPath><g clip-path="url(#${clip})">`);
  for(const path of park.paths)content.push(shape(path.geometry,parkPathColors[path.kind],'#899378',0.12));
  content.push('</g>');
  for(const f of park.facilities){
    content.push(shape(f.geometry,parkFacilityColors[f.category],'#666d61',0.3));
    if(f.building)content.push(shape(f.building.geometry,f.building.use==='commercial'?'#70a6da':'#968b80','#565048',0.3));
    if(f.potentialFence)content.push(shape(f.potentialFence,'none','#5e7162',0.25,1,'0.5 0.3'));
    content.push(dot(f.entrance,0.43,'#86552f'));
  }
  for(const bridge of park.bridges??[])content.push(shape(bridge.geometry,'#d9c8a5','#7a6d55',0.3));
  for(const gate of park.entrances.filter(gate=>gate.reconciled!==false))content.push(shape(gate.transition,'#f4edde'));
  if(diagnostic){
    if(park.landscape){content.push(shape(park.landscape.meadowCore,'none','#718d45',0.4,1,'1.5 0.8'));for(const c of park.activityCenters)content.push(shape(c.geometry,'none','#996b36',0.5,1,'1 0.6'),label(c.at,c.id,2));}
    for(const room of park.rooms??[])content.push(shape(room.geometry,'none','#56775a',0.3,1,'1.5 0.8'),label(room.center,room.role,2.2));
    content.push(shape(park.actualRobotCenterSurface??park.robotCenterSurface,'#557ec9','none',0,0.28));
    for(const path of park.paths)content.push(shape(path.centerline,'none',path.kind==='secondary'?'#bd7d29':path.kind==='scenic'?'#557d4f':'#375f9c',0.35));
    for(const node of park.graph.nodes)content.push(dot(node.at,0.35,'#254a6d'));
    for(const f of park.facilities){content.push(shape(f.allocationRegion,'none','#ad7a29',0.35,1,'1 0.6'),shape(f.interaction.geometry,'#f3ba55','none',0,0.7),
      dot(f.access,0.7,f.interaction.robotAccessible?'#235f63':'#b54338'),label([f.access[0],f.access[1]-1.3],f.kind));}
    for(const gate of park.entrances)content.push(dot(gate.threshold,0.8,gate.reconciled===false||gate.pedestrianAccessible===false?'#b54338':'#267b53'));
  }
  content.push(`<rect x="${left+1}" y="${top+h-3}" width="${metricBar}" height="0.7" fill="#27332c"/>`,label([left+1+metricBar/2,top+h-3.6],metricBar+' m',1.5));
  return `<svg x="${x}" y="${y}" width="580" height="380" viewBox="${left} ${top} ${w} ${h}" preserveAspectRatio="xMidYMid meet">${content.join('')}</svg>`;
}

/** Vector contact sheet drawn from the same metric park plan and colors as the live view. */
export function createParkContactSheet(parks,seed){
  const composition=parks.some(park=>park.landscape);
  const landscape=parks.some(park=>park.rooms);
  const headerHeight=landscape||composition?80:60;
  const height=Math.max(160,headerHeight+20+parks.length*450);
  const rows=parks.map((park,i)=>{
    const y=headerHeight+i*450;
    return `<text x="20" y="${y+16}" font-size="17" font-weight="bold">${escape(park.id)} · ${escape(park.program)} · ${Math.round(park.analysis.area)} m² · ${park.facilities.length} facilities · ${park.entrances.length} gates</text>
      <text x="20" y="${y+40}" font-size="13">Park layout</text><text x="620" y="${y+40}" font-size="13">Routes, activity regions and robot clearance</text>
      <rect x="20" y="${y+48}" width="580" height="380" fill="#eeeae0" stroke="#b6b5a8"/><rect x="620" y="${y+48}" width="580" height="380" fill="#eeeae0" stroke="#b6b5a8"/>
      ${panel(park,false,20,y+48)}${panel(park,true,620,y+48)}`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1220" height="${height}" viewBox="0 0 1220 ${height}" font-family="Arial,sans-serif" fill="#26352e"><rect width="1220" height="${height}" fill="#faf9f4"/>
    <text x="20" y="25" font-size="22" font-weight="bold">CHUGGA · ${composition?'Landscape Composition':landscape?'Landscape Rooms':'Large Park Architecture'} · seed ${escape(seed)}</text>
    <text x="20" y="45" font-size="12">Gold: courts · teal: sports · peach: playground · grey: buildings · blue: water · blue routes: primary · orange: secondary · green: gates</text>${composition?`<text x="20" y="64" font-size="12">Light green: open lawn · dark green: canopy mass · dashed green: meadow core · dashed brown: activity center</text>`:landscape?`<text x="20" y="64" font-size="12">Landscape rooms</text>${Object.entries(landscapeRoomColors).map(([role,color],i)=>`<rect x="${130+i*120}" y="54" width="12" height="12" fill="${color}"/><text x="${146+i*120}" y="64" font-size="12">${role}</text>`).join('')}`:''}${rows.join('')}</svg>`;
}
