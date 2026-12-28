import { cleanArea, containsPoint, empty, intersection, point, polygon, polygons, subtract, union, write } from '../geometry/geometry.js';
import { distance, center } from './landscape-rooms.js';

const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
const largest=shape=>polygons(shape).sort((a,b)=>b.getArea()-a.getArea())[0]??empty;

export function readParkSite(shape,frame,gates,random){
  const coords=shape.getCoordinates().map(p=>[p.x,p.y]),origin=center(shape);
  const extents=[frame.u,frame.v].map(axis=>{const values=coords.map(at=>dot(at,axis));return Math.max(...values)-Math.min(...values);});
  const width=Math.min(...extents),aspect=Math.max(...extents)/Math.max(1,width),area=shape.getArea();
  const step=clamp(Math.sqrt(area/4500),1.6,3),bounds=shape.getEnvelopeInternal(),boundary=shape.getBoundary(),has=containsPoint(shape);
  const phase=Array.from({length:5},()=>random()*Math.PI*2);
  const scale=Math.max(25,Math.sqrt(area)),axis=extents[0]>=extents[1]?frame.u:frame.v,normal=[-axis[1],axis[0]];
  // Smooth shared field, in normalized site coordinates. It carries no elevation units.
  function field(at){
    const d=at.map((value,i)=>value-origin[i]),x=dot(d,axis)/scale,y=dot(d,normal)/scale;
    return 0.48*Math.sin(x*5+phase[0])+0.34*Math.cos(y*6+phase[1])+0.17*Math.sin((x+y)*11+phase[2])+0.09*Math.cos((x-y)*17+phase[3]);
  }
  const cols=Math.ceil((bounds.getMaxX()-bounds.getMinX())/step),rows=Math.ceil((bounds.getMaxY()-bounds.getMinY())/step),cells=[];
  for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
    const at=[bounds.getMinX()+(x+0.5)*step,bounds.getMinY()+(y+0.5)*step],p=point(at);
    if(has(p))cells.push({x,y,at,h:field(at),depth:boundary.distance(p),gateDistance:Math.min(100,...gates.map(g=>distance(at,g.inside)))});
  }
  return {shape,area,width,aspect,axis,normal,origin,scale,step,cells,cols,rows,field,phases:phase,bounds,frame,gates};
}

export function conceptChoices(site,random){
  const {area,aspect,width}=site;
  if(area<4300||width<25)return ['compact-green','woodland-ramble'];
  const choices=[{id:'great-meadow',weight:aspect<2?4:1},{id:'woodland-ramble',weight:2.6},{id:'civic-destination',weight:site.gates.length>=4?3:1},
    ...(area>8000&&width>55?[{id:'lake-centered',weight:3.6}]:[]),
    ...(aspect>1.45?[{id:'valley-sequence',weight:aspect>2?6:2}]:[])];
  return choices.map(item=>({...item,key:-Math.log(Math.max(1e-8,random()))/item.weight})).sort((a,b)=>a.key-b.key).slice(0,3).map(c=>c.id);
}

// Vectorize runs of selected raster cells, then gently round the actual
// threshold contour. A final clip keeps even irregular and holed sites valid.
function vectorize(site,cells,domain,radius){
  if(!cells.length)return empty;
  const rows=new Map();
  for(const c of cells){if(!rows.has(c.y))rows.set(c.y,[]);rows.get(c.y).push(c.x);}
  const boxes=[],s=site.step,x0=site.bounds.getMinX(),y0=site.bounds.getMinY();
  for(const [y,list] of rows){
    list.sort((a,b)=>a-b);let start=list[0],end=start;
    const push=()=>boxes.push(polygon([[x0+start*s,y0+y*s],[x0+(end+1)*s,y0+y*s],[x0+(end+1)*s,y0+(y+1)*s],[x0+start*s,y0+(y+1)*s]]));
    for(const x of list.slice(1)){if(x>end+1){push();start=x;}end=x;}push();
  }
  const raw=cleanArea(union(boxes)),smooth=raw.buffer(radius).buffer(-2*radius).buffer(radius);
  return cleanArea(intersection(domain,smooth));
}

export function composeMasses(site,concept,random,primaryWidth){
  const {shape,area,scale,axis,normal,cells}=site;
  const inner=shape.buffer(-Math.max(5,primaryWidth+2)),has=inner.isEmpty()?()=>false:containsPoint(inner);
  let water=empty;
  const waterDesire=concept==='lake-centered'?0.13+random()*0.09:concept==='valley-sequence'&&area>9500?0.065:concept==='civic-destination'&&area>10000&&random()<0.45?0.022:0;
  if(waterDesire){
    const eligible=cells.filter(c=>c.depth>6&&c.gateDistance>9&&has(point(c.at)));
    const low=[...eligible].sort((a,b)=>(a.h-a.depth/scale*0.8)-(b.h-b.depth/scale*0.8))[0];
    if(low){
      const rank=c=>{
        const delta=c.at.map((v,i)=>v-low.at[i]);
        return Math.hypot(dot(delta,axis)*0.72,dot(delta,normal)*1.35)/scale+c.h*0.19;
      };
      for(const fraction of [waterDesire,waterDesire*0.72,waterDesire*0.48]){
        const selection=[...eligible].sort((a,b)=>rank(a)-rank(b)).slice(0,Math.round(area*fraction/site.step**2));
        const body=largest(vectorize(site,selection,inner,Math.max(2.5,site.step*1.35)));
        if(body.getArea()<Math.min(150,area*0.018)||body.buffer(-2).isEmpty())continue;
        const clear=cleanArea(subtract(shape,body)).buffer(-primaryWidth/2-0.12);
        if(polygons(clear).some(part=>site.gates.every(g=>part.covers(point(g.inside))))){water=body;break;}
      }
    }
  }
  const dry=cleanArea(subtract(shape,water)),dryHas=containsPoint(dry);
  const available=cells.filter(c=>dryHas(point(c.at)));
  const lawnShare=({'great-meadow':0.48,'lake-centered':0.28,'woodland-ramble':0.22,'civic-destination':0.32,'valley-sequence':0.37,'compact-green':0.56})[concept];
  // Great lawn uses a single continuous central mass; valley uses a chain
  // of broad clearings. Woodland puts glades at field maxima.
  const meadowScore=c=>{
    const delta=c.at.map((v,i)=>v-site.origin[i]),x=dot(delta,axis)/scale,y=dot(delta,normal)/scale;
    if(concept==='valley-sequence')return c.depth/scale*1.8-Math.abs(y)*1.2+0.32*Math.cos(x*11)+0.16*c.h;
    if(concept==='woodland-ramble')return c.h*0.8+c.depth/scale*0.9;
    if(concept==='lake-centered')return (water.isEmpty()?0:Math.min(20,water.distance(point(c.at)))/scale)*0.5+c.depth/scale*1.2+c.h*0.36;
    return c.depth/scale*2.8-Math.hypot(x,y)*0.6+c.h*0.28;
  };
  const ranked=[...available].sort((a,b)=>meadowScore(b)-meadowScore(a));
  const raw=vectorize(site,ranked.slice(0,Math.round(area*lawnShare/site.step**2)),dry,Math.max(2,site.step));
  const meadow=concept==='valley-sequence'||concept==='woodland-ramble'?raw:largest(raw);
  const canopyShare=concept==='woodland-ramble'?0.63:concept==='compact-green'?0.32:concept==='great-meadow'?0.38:0.43;
  const canDomain=cleanArea(subtract(dry,meadow.buffer(0.6))),canHas=containsPoint(canDomain);
  const canopyScore=c=>-c.h*0.55+Math.min(15,c.gateDistance)/scale*0.9-Math.abs(c.depth-10)/scale*0.55;
  const canopyCells=available.filter(c=>canHas(point(c.at))).sort((a,b)=>canopyScore(b)-canopyScore(a));
  const canopy=vectorize(site,canopyCells.slice(0,Math.round(area*canopyShare/site.step**2)),canDomain,Math.max(2,site.step));
  return {water,meadow,canopy,waterDesire,landscape:{field:{kind:'smooth-composition-scalar',origin:site.origin,axes:[axis,normal],scale,phases:site.phases,gridSpacing:site.step},water:write(water),meadowCore:write(meadow),canopyMass:write(canopy)}};
}
