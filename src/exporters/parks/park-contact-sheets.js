import { createVectorPdf } from '../plazas/plaza-contact-sheets.js';
import { geometryPath } from './large-park-diagrams.js';

const W=1500,H=690,PANEL=472,HEIGHT=505;
const colors={water:'#a8d6ef',shoreline:'#e6dfd0',waterfront:'#e6dfd0',road:'#91979a',median:'#b7d397',parkingLot:'#c4c1b7',
  parkGrass:'#b9d6a5',greenspace:'#9dc38c',parkFence:'#787262',fencedLot:'#d1c5b3',pedestrian:'#eae6db',coastalSidewalk:'#eae6db',
  parkSidewalk:'#eae6db',parkPath:'#f5f0e5',plaza:'#f3d993',crossing:'#d9d6ca',drivewayCrossing:'#e6d9bf',building:'#a29a90',
  miniParkRestaurant:'#598bc4',miniParkPlayground:'#d9b477',miniParkWater:'#a8d6ef',miniParkDecorative:'#c7b8a2',parkWater:'#a8d6ef',
  parkSports:'#7badaa',parkPlayground:'#dcb48b',parkBuilding:'#968b80'};
const fixtures={tree:'#644d33',bench:'#875b3d',streetlight:'#364454',trashBin:'#323c34',tableSet:'#ad7844',sculpture:'#78718d',
  fountain:'#398ec2',kiosk:'#bf6335',bikeRack:'#5787bc',bollard:'#252a30',trafficLight:'#d19629',busShelter:'#167b88'};
const zoning={residential:'#75b477',office:'#67b8b2',commercial:'#70a6da','mixed-use':'#a982bb'};
const crownColors={broadCanopy:'#4e984f',ornamental:'#8ab96b',columnar:'#3f914c',coniferous:'#28684a',weeping:'#82a65b'};
const round=(at,r)=>({type:'Polygon',coordinates:[Array.from({length:25},(_,i)=>[at[0]+r*Math.cos(i*Math.PI/12),at[1]+r*Math.sin(i*Math.PI/12)])]});
const trace=coordinates=>({type:'LineString',coordinates});
const fmt=n=>Number(n.toFixed(3)).toString();
const rgb=c=>c.slice(1).match(/../g).map(x=>fmt(parseInt(x,16)/255)).join(' ');
const pdfEscape=s=>String(s).replace(/[^\x20-\x7e]/g,'-').replace(/[\\()]/g,'\\$&');
const xml=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));

function primitives(park,mode){
  const result=[],draw=(geometry,fill,stroke=null,width=.12,alpha=false)=>{if(geometry)result.push({geometry,fill,stroke,width,alpha});};
  const surfaces=mode===0?park.beforeSurfaces:park.afterSurfaces;
  for(const [key,color] of Object.entries(colors)){
    // The pre-furniture paving is the physical ground; occupied footprints are drawn separately.
    draw(key==='parkPath'||key==='parkGrass'?park.beforeSurfaces[key]:surfaces[key],color);
  }
  for(const building of park.adjacentBuildings)draw(building.geometry,zoning[building.use]??"#a29a90");
  draw(park.geometry,null,'#738762',.2);
  for(const crossing of park.crossings)draw(crossing.geometry,'#dad8ca','#f6f5f0',.1);
  if(mode===2){
    draw(park.robotClearanceContext,'#426dcc',null,0,true);
    draw(park.openFrontage,'#36987e',null,0);
    for(const cell of park.planner?.voronoi?.cells??[])draw(cell.original,null,'#8b4da7',.14);
    for(const centerline of park.centerlines)draw(centerline,null,'#346c91',.18);
    for(const recess of park.planner?.seatingRecesses??[])draw(recess,null,'#ba8039',.16);
    for(const item of park.furniture)draw(item.robotClearanceFootprint,'#d07863',null,0,true);
  }
  if(mode!==0){
    for(const item of park.furniture)if(item.canopyDiameter){
      draw(item.tree?.canopyGeometry??round(item.center,item.canopyDiameter/2),crownColors[item.tree?.archetype]??'#4e984f',null,0,true);
    }
    for(const item of park.furniture){
      draw(item.physicalFootprint,fixtures[item.kind]??'#705c49','#302d2a',.06);
      if(item.tree?.trunkGeometry)draw(item.tree.trunkGeometry,'#60452e');
      if(mode===2&&(item.operatingGeometry??item.reservationGeometry))draw(item.operatingGeometry??item.reservationGeometry,null,'#d58f36',.12);
      if(mode===2&&item.queueGeometry)draw(item.queueGeometry,'#d59c34',null,0,true);
      if(Number.isFinite(item.bearingRadians))draw(trace([item.center,[item.center[0]+Math.cos(item.bearingRadians)*.5,item.center[1]+Math.sin(item.bearingRadians)*.5]]),null,'#ffffff',.08);
    }
  }
  for(const building of park.adjacentBuildings)for(const entrance of building.entrances??[])if(entrance.door?.length>=2)draw(trace(entrance.door),null,"#a02c53",.25);
  for(const gate of park.entrances){
    if(mode===2&&gate.centerline)draw(trace(gate.centerline),null,'#326d91',.2);
    if(gate.threshold)draw(round(gate.threshold,.45),gate.robotAccessible?'#45904b':'#bc4b4e','#ffffff',.1);
  }
  for(const destination of park.destinations)if(destination.at)draw(round(destination.at,.4),destination.robotAccessible?'#713b9d':'#bc4b4e','#ffffff',.1);
  return result;
}

function panels(park){
  const scale=Math.min((PANEL-14)/Math.max(1,park.crop.width),(HEIGHT-14)/Math.max(1,park.crop.height));
  const unit=[1,2,5,10,20,50,100].filter(x=>x*scale<PANEL*.23).at(-1)??1;
  return [0,1,2].map(mode=>({title:['01  Ground / pre-furniture','02  Furnished park','03  Navigation and diagnostics'][mode],
    left:22+mode*(PANEL+20),top:75,scale,unit,primitives:primitives(park,mode)}));
}
const summary=park=>park.algorithm+' | '+park.kind+' park | '+park.area.toFixed(1)+' m2 | '+park.diagnostics.accessibleEntrances+'/'+park.diagnostics.entranceCount+' accessible entrances | '+(park.vegetation?.count??park.furniture.filter(f=>f.belongsToPark&&f.kind==='tree').length)+' trees';
const fixtureLegend=park=>[...new Set(park.furniture.map(f=>f.kind))].sort().map(kind=>({kind,color:fixtures[kind]??'#705c49'}));
const legend='Green crowns / brown trunks | blue clearance and centerlines | red obstacle envelopes | purple Voronoi edges / pickup points | green/red gates = accessible/inaccessible';

function pageCommands(park,metadata){
  const commands=[],add=(...parts)=>commands.push(parts.join(' ')),text=(x,y,s,size=11,bold=false)=>add('0.12 0.16 0.18 rg BT',bold?'/F2':'/F1',size,'Tf',fmt(x),fmt(H-y),'Td','('+pdfEscape(s)+') Tj ET');
  text(22,27,park.id+' | seed '+metadata.seed,22,true);text(22,48,summary(park),12);
  for(const panel of panels(park)){
    const {left,top,scale,unit}=panel,ox=left+(PANEL-park.crop.width*scale)/2,oy=top+(HEIGHT-park.crop.height*scale)/2;
    text(left,top-9,panel.title,13,true);
    add('0.96 0.95 0.92 rg',left,H-top-HEIGHT,PANEL,HEIGHT,'re f');
    add('q',left,H-top-HEIGHT,PANEL,HEIGHT,'re W n');
    const map=p=>[ox+(p[0]-park.crop.minX)*scale,H-oy-(p[1]-park.crop.minY)*scale];
    const path=(coords,close)=>{if(!coords?.length)return;const start=map(coords[0]);add(...start.map(fmt),'m');for(const p of coords.slice(1))add(...map(p).map(fmt),'l');if(close)add('h');};
    const draw=({geometry,fill,stroke,width,alpha})=>{
      if(geometry.type==='GeometryCollection'){for(const g of geometry.geometries)draw({geometry:g,fill,stroke,width,alpha});return;}
      add('q');if(fill)add(rgb(fill),'rg');if(stroke)add(rgb(stroke),'RG',fmt(Math.max(.35,width*scale)),'w 1 j 1 J');if(alpha)add('/GS1 gs');
      const {type,coordinates:c}=geometry;
      if(type==='Polygon')c.forEach(r=>path(r,true));else if(type==='MultiPolygon')c.forEach(p=>p.forEach(r=>path(r,true)));
      else if(type==='LineString')path(c,false);else if(type==='MultiLineString')c.forEach(r=>path(r,false));
      else {add('Q');return;}add(fill&&stroke?'B*':fill?'f*':'S','Q');
    };
    panel.primitives.forEach(draw);add('Q');
    add('0.14 0.2 0.17 rg',left+12,H-top-HEIGHT+10,fmt(unit*scale),4,'re f');text(left+12,top+HEIGHT-18,unit+' m',10,true);
  }
  text(22,615,legend,10);text(22,635,'Parking/roads gray | grass green | paving cream | commercial blue | playground ochre | orientation tick white',10);
  let keyX=22;for(const {kind,color} of fixtureLegend(park)){add(rgb(color),'rg',keyX,H-598,8,8,'re f');text(keyX+12,596,kind,9);keyX+=22+kind.length*5.5;}
  text(22,655,'All panels share a metric crop. Navigation highlights final robot-center geometry. Full diagnostics and geometry are in the JSON exports.',10);
  return commands.join('\n');
}

export function createParkPdf(dataset){
  return createVectorPdf(dataset.parks.length?dataset.parks.map(p=>pageCommands(p,dataset.metadata)):['BT /F2 22 Tf 30 650 Td (No parks generated.) Tj ET'],W,H);
}
const svgGeometry=g=>g?.type==="GeometryCollection"?g.geometries.map(svgGeometry).join(""):geometryPath(g);
export function createParkSvg(park,metadata){
  const sections=panels(park).map((panel,i)=>{
    const ox=panel.left+(PANEL-park.crop.width*panel.scale)/2,oy=panel.top+(HEIGHT-park.crop.height*panel.scale)/2;
    const graphics=panel.primitives.map(p=>'<path d="'+svgGeometry(p.geometry)+'" fill="'+(p.fill??'none')+'" stroke="'+(p.stroke??'none')+'" stroke-width="'+p.width+'" fill-rule="evenodd" opacity="'+(p.alpha ? .3 : 1)+'"/>').join('');
    return '<text x="'+panel.left+'" y="'+(panel.top-9)+'" font-size="13">'+xml(panel.title)+'</text><rect x="'+panel.left+'" y="'+panel.top+'" width="'+PANEL+'" height="'+HEIGHT+'" fill="#f6f3ec"/><clipPath id="p'+i+'"><rect x="'+panel.left+'" y="'+panel.top+'" width="'+PANEL+'" height="'+HEIGHT+'"/></clipPath><g clip-path="url(#p'+i+')"><g transform="translate('+ox+' '+oy+') scale('+panel.scale+') translate('+(-park.crop.minX)+' '+(-park.crop.minY)+')">'+graphics+'</g></g><rect x="'+(panel.left+12)+'" y="'+(panel.top+HEIGHT-14)+'" width="'+panel.unit*panel.scale+'" height="4" fill="#26332f"/><text x="'+(panel.left+12)+'" y="'+(panel.top+HEIGHT-18)+'" font-size="10">'+panel.unit+' m</text>';
  });
  let keyX=22;const keys=fixtureLegend(park).map(({kind,color})=>{const x=keyX;keyX+=22+kind.length*5.5;return '<rect x="'+x+'" y="585" width="8" height="8" fill="'+color+'"/><text x="'+(x+12)+'" y="593" font-size="9">'+xml(kind)+'</text>';}).join('');
  return '<svg xmlns="http://www.w3.org/2000/svg" width="'+W+'" height="'+H+'" viewBox="0 0 '+W+' '+H+'" font-family="Arial"><rect width="100%" height="100%" fill="#fff"/><text x="22" y="27" font-size="22" font-weight="bold">'+xml(park.id+' | seed '+metadata.seed)+'</text><text x="22" y="48" font-size="12">'+xml(summary(park))+'</text>'+sections.join('')+keys+'<text x="22" y="615" font-size="11">'+xml(legend)+'</text></svg>';
}
