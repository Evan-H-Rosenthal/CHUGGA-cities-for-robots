import { readGeometry as read, write, polygon, polygons, line, union, intersection, subtract, cleanArea } from '../../engine/geometry/geometry.js';

function bezier(points){
  if(points.length!==4)return points;
  return Array.from({length:41},(_,i)=>{
    const t=i/40,u=1-t;
    return [0,1].map(k=>u**3*points[0][k]+3*u*u*t*points[1][k]+3*u*t*t*points[2][k]+t**3*points[3][k]);
  });
}
const asPoint=p=>Array.isArray(p)?p:[p.x,p.y];
const kind=type=>String(type??'object').toLowerCase();
export function normalizeUpstream(site,algorithm,seed,data){
  const shape=read(site.boundary),pathParts=[],terrain=[],features=[];
  const addTerrain=(ring,role,holes=[])=>{
    if(ring?.length>=3)terrain.push({kind:kind(role),geometry:write(intersection(shape,polygon(ring.map(asPoint),holes.map(h=>h.map(asPoint)))))});
  };
  const addPath=(coords,width)=>{
    if(coords?.length>1&&Number.isFinite(width))pathParts.push(line(coords.map(asPoint)).buffer(Math.max(0.05,width/2)));
  };
  if(algorithm==='ParkManager'){
    for(const p of data.paths??[])if(!p.hidden)addPath([[p.ax,p.ay],[p.bx,p.by]],p.width);
    addTerrain(data.lake,'water');
    for(const f of data.furniture??[]){
      if(kind(f.kind)==='fence'&&f.size>0){
        const vx=Math.sin(f.rotation??0)*f.size/2,vy=Math.cos(f.rotation??0)*f.size/2;
        features.push({type:'fenceLine',points:[[f.x-vx,f.y-vy],[f.x+vx,f.y+vy]]});
      }else features.push({type:kind(f.kind),at:[f.x,f.y],radius:f.radius,width:kind(f.kind)==='bench'?f.size:undefined,asset:f.asset,rotation:f.rotation??0});
    }
  }else if(algorithm==='PlaceMaker'){
    for(const layer of data.layers??[]){
      for(const net of layer.nets??[]){
        if(/fence/i.test(net.role)){features.push({type:'fenceLine',points:bezier(net.pts),radius:0.12});continue;}
        addPath(bezier(net.pts),net.width);
      }
      for(const s of [...(layer.surfaces??[]),...(layer.areas??[])])addTerrain(s.ring,s.role);
      for(const region of layer.regions??[])if(region.tags?.includes('water'))addTerrain(region.ring,'water');
      for(const s of layer.terraform??[])if(/water|lake|pond/i.test(s.kind))addTerrain(s.ring,'water');
      for(const f of layer.objects??[])features.push({type:kind(f.role),at:f.p,radius:f.r,rotation:f.yaw});
    }
    if(!pathParts.length&&!(data.layers??[]).length)throw Error('PlaceMaker returned no park layers: '+JSON.stringify(data.issues??[]));
  }else {
    for(const room of data.rooms??[]){
      if(/^road/.test(room.areaType??'')){if(room.areaShape?.length>=3)pathParts.push(polygon(room.areaShape,room.interior??[]));}
      else addTerrain(room.areaShape,room.areaType,room.interior??[]);
      for(const f of room.objList??[]){
        if(!f.translate||['grass','drygrass'].includes(f.featureType))continue;
        features.push({type:kind(f.featureType),at:[f.translate[0],f.translate[2]],radius:Math.max(f.width2D??1,f.height2D??1)/2,width:f.width2D,height:f.height2D,rotation:f.orient??0,asset:f.modelId});
      }
    }
  }
  const paths=cleanArea(intersection(shape,union(pathParts)));
  const sidewalk=cleanArea(subtract(shape.buffer(2.3),shape));
  return {algorithm,seed:String(seed),boundary:site.boundary,entrances:site.entrances,sidewalk:write(sidewalk),paths:write(paths),regions:polygons(subtract(shape,paths)).map(write),terrain,features,data};
}
