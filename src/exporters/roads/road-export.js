import { point, write } from '../../engine/geometry/geometry.js';
import { geometryPath } from '../parks/large-park-diagrams.js';
const roadColors={coastal:'#646a70',riverbank:'#758189',main:'#62686d',major:'#858a8e',minor:'#a0a4a6',oneway:'#b2b5b5'};
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
function layers(data){
  const list=[],draw=(geometry,fill,stroke=null,width=.12)=>{if(geometry)list.push({geometry,fill,stroke,width});};
  draw(data.water,'#abd7ed');draw(data.sidewalk,'#e7e1d6');draw(data.pavement,'#4c5257');
  for(const [kind,geometry] of Object.entries(data.byKind).sort(([a],[b])=>['minor','oneway','major','main','riverbank','coastal'].indexOf(a)-['minor','oneway','major','main','riverbank','coastal'].indexOf(b)))draw(geometry,roadColors[kind]??'#858a8e');
  draw(data.median,'#a8c78e');
  const markings=data.laneLayout?.markings;
  if(markings){draw(markings.center,null,'#f8d879',.18);draw(markings.separators,null,'#fff',.12);draw(markings.oneWayArrows,null,'#fff',.18);draw(markings.turns,null,'#fff',.15);}
  for(const crossing of data.crossings)draw(crossing.geometry,'#f5f4ef','#62686d',.1);
  for(const pole of data.signalPoles)draw(pole.geometry,'#e1a139','#392f1b',.08);
  if(data.signalPlan){
    for (const anomaly of data.signalPlan.anomalies??[]) {
      if (anomaly.at) draw(write(point(anomaly.at).buffer(.65)),'#e940dc','#fff',.08);
    }
    const mark=(coordinates,color,width)=>draw({type:'LineString',coordinates},null,color,width);
    for(const post of data.signalPlan.posts){
      if(post.arm)mark(post.arm,'#f7ad36',.17);
      for(const head of [...(post.heads??[]),...post.pedestrianHeads]){
        mark([head.at,head.at.map((x,i)=>x+.8*head.facing[i])],head.laneIds?'#ff7150':'#29cc92',.24);
      }
    }
  }
  return list;
}
const geoPath=g=>g?.type==='GeometryCollection'?g.geometries.map(geoPath).join(''):geometryPath(g);
export function createRoadSvg(data,diagnostic=false){
  const height=4096*data.height/data.width;
  const graphics=layers(data).map(({geometry,fill,stroke,width})=>'<path d="'+geoPath(geometry)+'" fill="'+(fill??'none')+'" stroke="'+(stroke??'none')+'" stroke-width="'+width+'" fill-rule="evenodd"/>').join('');
  const report=data.roadRefinement;
  const diagnosticPath=(geometry,color,width,dash='')=>'<path d="'+geoPath(geometry)+'" fill="none" stroke="'+color+'" stroke-width="'+width+'" '+(dash?'stroke-dasharray="'+dash+'"':'')+'/>';
  const diagnosticGraphics=diagnostic&&report?[
    ...(data.intersectionTraffic??[]).filter(j=>j.envelope).map(j=>diagnosticPath(j.envelope,'#087f78',1.2,'2 1')),
    ...(report.corridors?.after.conflicts??[]).map(c=>diagnosticPath(c.geometry,c.kind==='clearance'?'#ffb300':'#da1649',.9)),
    ...(report.surface?.issues??[]).map(issue=>issue.geometry?diagnosticPath(issue.geometry,'#f00083',1):'<circle cx="'+issue.at[0]+'" cy="'+issue.at[1]+'" r="1.5" fill="#f00083"/>'),
    ...report.after.issues.overlappingEnvelopes.map(issue=>diagnosticPath({type:'LineString',coordinates:[issue.from,issue.to]},'#c73942',1.3,'2 1')),
    ...report.after.issues.closeJunctions.map(issue=>diagnosticPath({type:'LineString',coordinates:[issue.from,issue.to]},'#c58a25',.8,'1 1')),
    ...report.after.issues.acuteApproaches.map(issue=>'<circle cx="'+issue.at[0]+'" cy="'+issue.at[1]+'" r="2.5" fill="#f4aa35" fill-opacity=".65"/>'),
    ...report.after.issues.residualSegments.map(issue=>diagnosticPath(issue.geometry,'#c73942',1,'1 1')),
    ...report.repairs.flatMap(repair=>[diagnosticPath(repair.before,'#b44c45',1,'1.5 1'),...(repair.after?[diagnosticPath(repair.after,'#277ad3',1.5)]:[])])
  ].join(''):'';
  const signalDiagnostics=diagnostic ? (data.signalPlan?.anomalies??[]).map(a=>{
    const c=a.context??{};
    const label=[data.signalPlan.stage,c.junctionId!=null?'Junction '+c.junctionId:'Isolated crossing',
      a.reason,c.approachId,a.laneIds?.join(', '),a.crossingId!=null?'Crossing '+a.crossingId: null,
      a.endIndex!=null?'End '+a.endIndex:null,a.targetEndIndex!=null?'Destination '+a.targetEndIndex:null,a.detail,c.installed?'Installed support':'Missing support'].filter(Boolean).join(' / ');
    const line=coords=>'<path d="'+geoPath({type:'LineString',coordinates:coords})+'" fill="none" stroke="#e940dc" stroke-width=".25" stroke-dasharray=".5 .25"/>';
    return '<g><title>'+escape(label)+'</title>'+
      (c.lanePaths??[]).map(l=>line([l.from,l.to])).join('')+
      (c.curb&&c.waiting?line([c.curb,c.waiting]):'')+
      (c.waiting&&c.target?line([c.waiting,c.target]):'')+
      (a.at?'<circle cx="'+a.at[0]+'" cy="'+a.at[1]+'" r=".65" fill="#e940dc"/>':'')+'</g>';
  }).join('') : '';
  const legend=Object.entries(roadColors).map(([kind,color],i)=>'<rect x="'+(8+i*82)+'" y="34" width="11" height="11" rx="1" fill="'+color+'"/><text x="'+(23+i*82)+'" y="43">'+kind+'</text>').join('');
  const unit=[5,10,20,50,100,200].filter(n=>n<=data.width*.18).at(-1)??1;
  return '<svg xmlns="http://www.w3.org/2000/svg" width="4096" height="'+Math.round(height+160)+'" viewBox="0 0 '+data.width+' '+(data.height+160*data.width/4096)+'"><rect width="100%" height="100%" fill="#f5f2e9"/>'+graphics+diagnosticGraphics+signalDiagnostics+
    '<g transform="translate(0 '+data.height+') scale('+data.width/4096*3+') " font-family="Arial" font-size="12"><text x="8" y="18">Road network · seed '+escape(data.seed)+(diagnostic?' · road diagnostics (pink surface flags, blue repairs, teal compound, red overlaps, amber acute/close)':' · provisional crossings and signals')+'</text>'+legend+'</g><rect x="5" y="'+(data.height-8)+'" width="'+unit+'" height="1" fill="#202830"/><text x="5" y="'+(data.height-10)+'" font-family="Arial" font-size="3">'+unit+' m</text></svg>';
}
export async function createRoadPng(data){
  if(typeof OffscreenCanvas==='undefined'||typeof Path2D==='undefined')return null;
  const scale=4096/Math.max(data.width,data.height);
  const mapHeight=Math.ceil(data.height*scale),canvas=new OffscreenCanvas(Math.ceil(data.width*scale),mapHeight+100);
  const ctx=canvas.getContext('2d');ctx.fillStyle='#f5f2e9';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.scale(scale,scale);
  for(const {geometry,fill,stroke,width} of layers(data)){const path=new Path2D(geoPath(geometry));if(fill){ctx.fillStyle=fill;ctx.fill(path,'evenodd');}if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke(path);}}
  ctx.resetTransform();ctx.fillStyle='#f5f2e9';ctx.fillRect(0,mapHeight,canvas.width,100);ctx.fillStyle='#26332f';ctx.font='20px Arial';
  ctx.fillText('Road network · seed '+data.seed+' · provisional crossings and signals',16,mapHeight+27);
  let x=16;for(const [kind,color] of Object.entries(roadColors)){ctx.fillStyle=color;ctx.fillRect(x,mapHeight+43,22,18);ctx.fillStyle='#26332f';ctx.fillText(kind,x+30,mapHeight+59);x+=110;}
  const unit=[5,10,20,50,100,200].filter(n=>n<=data.width*.18).at(-1)??1;
  ctx.fillRect(16,mapHeight+81,unit*scale,5);ctx.fillText(unit+' m',22+unit*scale,mapHeight+91);
  return canvas.convertToBlob({type:'image/png'});
}
