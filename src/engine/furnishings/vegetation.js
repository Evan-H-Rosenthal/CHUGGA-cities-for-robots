import { point, polygons, union, intersection, cleanArea, lines, xy } from '../geometry/geometry.js';
import { treeRecord, canopyFootprint } from './tree-model.js';

export const canopyTargets={openLawn:[.1,.25],neighborhood:[.3,.55],ornamental:[.2,.45],grove:[.5,.75],woodland:[.75,.95]};
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);

export function linearPlanting(route,spacing){
  const coords=route.getCoordinates().map(xy),sites=[];
  let next=spacing/2,total=0;
  for(let i=1;i<coords.length;i++){
    const a=coords[i-1],b=coords[i],d=distance(a,b);
    while(next<total+d){const t=(next-total)/d;sites.push(a.map((v,j)=>v+(b[j]-v)*t));next+=spacing;}
    total+=d;
  }
  return sites;
}
export const perimeterPlanting=(region,spacing)=>lines(region.getBoundary()).flatMap(route=>linearPlanting(route,spacing));

export function plantVegetation({region,domain=region,random,seed,palette=['broadCanopy'],target=canopyTargets.neighborhood,
  method='scatter',density=.65,minimumTrunkGap=.6,protectedGround,road,crownKeepout,existing=[],route,spacing=8,maturityRange=[0,1]}){
  const trees=[],crowns=[],rejections={outside:0,spacing:0,clearance:0};
  if(region.isEmpty()||domain.isEmpty())return {trees,statistics:{count:0,coverage:0,rejections,archetypes:{},trunkDiameterRange:[]}};
  const desired=target[0]+random()*(target[1]-target[0]),box=domain.getEnvelopeInternal();
  const draw=()=>[box.getMinX()+random()*box.getWidth(),box.getMinY()+random()*box.getHeight()];
  const groves=Array.from({length:Math.max(1,Math.ceil(region.getArea()/450))},()=>draw());
  const stations=method==='linear'?(route?linearPlanting(route,spacing):[]):method==='perimeter'?perimeterPlanting(domain.buffer(-.65),spacing):null;
  const formal=method==='linear'||method==='perimeter',rowMaturity=maturityRange[0]+random()*(maturityRange[1]-maturityRange[0]);
  let coverage=0,attempts=0;
  // Bounded rejection sampling with a radius derived from each mature crown.
  while((formal||coverage<desired)&&attempts<Math.min(1800,Math.max(250,region.getArea()*2))){
    if(stations&&!stations.length)break;
    let at=stations?stations.shift():draw();
    if(method==='grove'&&random()<.8){const g=groves[Math.floor(random()*groves.length)],a=random()*Math.PI*2,r=Math.sqrt(random())*7;at=[g[0]+Math.cos(a)*r,g[1]+Math.sin(a)*r];}
    const archetype=formal?palette[0]:palette[Math.floor(random()*palette.length)];
    const maturity=formal?Math.max(0,Math.min(1,rowMaturity+(random()-.5)*.08)):maturityRange[0]+random()*(maturityRange[1]-maturityRange[0]);
    const tree=treeRecord({position:at,archetype,maturity,variationSeed:seed+':'+attempts++});
    const trunk=point(at).buffer(tree.trunkDiameter/2),crown=canopyFootprint(tree);
    if(!domain.covers(trunk)){rejections.outside++;continue;}
    if([...existing,...trees].some(other=>distance(at,other.position)<Math.max((tree.trunkDiameter+other.trunkDiameter)/2+minimumTrunkGap,(tree.canopy.dimensions[0]+other.canopy.dimensions[0])/2*density))){rejections.spacing++;continue;}
    if((crownKeepout&&crown.intersects(crownKeepout))||(protectedGround&&(trunk.intersects(protectedGround)||tree.canopy.baseHeight<2.5&&crown.intersects(protectedGround)))||(road&&(trunk.intersects(road)||tree.canopy.baseHeight<4.5&&crown.intersects(road)))){rejections.clearance++;continue;}
    trees.push(tree);crowns.push(crown);
    coverage=cleanArea(intersection(region,union(crowns))).getArea()/region.getArea();
  }
  const archetypes={};for(const tree of trees)archetypes[tree.archetype]=(archetypes[tree.archetype]??0)+1;
  const sizes=trees.map(t=>t.trunkDiameter);
  return {trees,statistics:{count:trees.length,targetCoverage:desired,coverage,rejections,archetypes,trunkDiameterRange:sizes.length?[Math.min(...sizes),Math.max(...sizes)]:[]}};
}
