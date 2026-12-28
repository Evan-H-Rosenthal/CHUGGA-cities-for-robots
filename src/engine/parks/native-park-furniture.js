import { seededRandom } from '../geometry/street-vectors.js';
import { cleanArea, edges, intersection, point, spatialIndex, subtract, union, write, xy } from '../geometry/geometry.js';
import { furnitureRectangle } from '../furnishings/furniture.js';
import { linearPlanting, plantVegetation, canopyTargets } from '../furnishings/vegetation.js';

const offset=(at,axis,distance)=>at.map((value,i)=>value+axis[i]*distance);
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);

// Furnish the existing native paths from their lawn side, preserving the
// original centerlines, paving and navigable area.
export function furnishNativePark({id,region,grass,paths,centerlines,entrances,sidewalk,fence,road,seed,pathWidth=3}){
  const random=seededRandom(seed+':native-park-furniture:'+id);
  const localPaths=cleanArea(intersection(region,paths));
  const gateKeepouts=union(entrances.filter(g=>g.transition.isWithinDistance(region,.1)).map(g=>g.transition.buffer(.8)));
  const ground=cleanArea(subtract(intersection(region,grass),gateKeepouts));
  const clear=localPaths.buffer(-.75),items=[],reservations=[];
  const counts={bench:0,trashBin:0,streetlight:0};
  function install(kind,at,u,shape,occupied=shape){
    const reserve=occupied.buffer(.12);
    if(!ground.covers(reserve)||reservations.some(r=>r.intersects(reserve)))return false;
    const size=kind==='bench'?[1.8,.55]:kind==='trashBin'?[.5,.5]:[.36,.36];
    items.push({id:id+'-fixture-'+(items.length+1),kind,center:at,bearingRadians:Math.atan2(u[1],u[0]),length:size[0],width:size[1],
      shape,occupiedShape:occupied,parkId:id,...(kind==="bench"&&{facing:[-u[1],u[0]]}),operatingGeometry:write(reserve)});
    reservations.push(reserve);counts[kind]++;
    return true;
  }
  for(const route of centerlines){
    const segments=edges(route), near=spatialIndex(segments);
    function stations(spacing){
      return linearPlanting(route,spacing).flatMap(at=>{
        const p=point(at),segment=near(p,.1).find(s=>s.distance(p)<.01);
        if(!segment||!clear.covers(p))return [];
        const a=xy(segment.getStartPoint().getCoordinate()),b=xy(segment.getEndPoint().getCoordinate()),d=distance(a,b);
        return d>0?[{at,u:b.map((v,i)=>(v-a[i])/d)}]:[];
      });
    }
    for(const {at,u} of stations(28+random()*8)){
      if(items.some(item=>item.kind==='bench'&&distance(item.center,at)<19))continue;
      const normal=[-u[1],u[0]];
      for(const sign of random()<.5?[1,-1]:[-1,1]){
        const outward=normal.map(v=>v*sign),center=offset(at,outward,pathWidth/2+1);
        const bench=furnitureRectangle(center,u,outward,1.8,.55);
        const occupied=union([bench,furnitureRectangle(offset(center,outward,-.4),u,outward,1.8,.45)]);
        if(!install('bench',center,sign===1?u.map(v=>-v):u,bench,occupied))continue;
        if(random()<.65){
          const bin=offset(center,u,1.45);
          install('trashBin',bin,u,furnitureRectangle(bin,u,outward,.5,.5));
        }
        break;
      }
    }
    for(const {at,u} of stations(24)){
      if(items.some(item=>item.kind==='streetlight'&&distance(item.center,at)<18))continue;
      const normal=[-u[1],u[0]];
      for(const sign of [1,-1]){
        const center=offset(at,normal,sign*(pathWidth/2+.65));
        if(install('streetlight',center,u,point(center).buffer(.18)))break;
      }
    }
  }
  const vegetationDomain=cleanArea(subtract(ground,union(reservations)));
  const near=region.buffer(12);
  const planted=plantVegetation({region:ground,domain:vegetationDomain,seed:seed+':trees:'+id,random,palette:['broadCanopy','broadCanopy','ornamental','weeping'],
    target:canopyTargets.neighborhood,method:'grove',density:.65,
    protectedGround:intersection(near,union([paths,sidewalk,fence,gateKeepouts,...reservations])),road:intersection(near,road)});
  for(const tree of planted.trees)items.push({id:id+'-tree-'+(items.length+1),kind:'tree',center:tree.position,length:tree.trunkDiameter,width:tree.trunkDiameter,
    shape:point(tree.position).buffer(tree.trunkDiameter/2),tree,canopyDiameter:tree.canopy.dimensions[0],parkId:id});
  return {id,geometry:write(region),...planted.statistics,furnitureCounts:counts,items};
}
