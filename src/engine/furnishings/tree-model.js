import { seededRandom } from '../geometry/street-vectors.js';
import { polygon, point, write } from '../geometry/geometry.js';

export const treeArchetypes = {
  broadCanopy: {height:[8,22],diameter:[5,16],trunk:[.25,1],aspect:.85,base:.36,shape:'broad'},
  ornamental: {height:[3,8],diameter:[2,7],trunk:[.1,.35],aspect:.92,base:.42,shape:'rounded'},
  columnar: {height:[8,20],diameter:[2,5],trunk:[.2,.65],aspect:.78,base:.38,shape:'columnar'},
  coniferous: {height:[6,20],diameter:[3,9],trunk:[.2,.8],aspect:.95,base:.17,shape:'tapered'},
  weeping: {height:[6,15],diameter:[6,15],trunk:[.3,.9],aspect:.86,base:.12,shape:'weeping'},
};
const aliases={park:'broadCanopy',spreadingStreet:'broadCanopy',uprightStreet:'columnar'};
const blend=([a,b],t)=>a+(b-a)*t;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));

export function treeRecord({position, archetype='ornamental', variationSeed, maturity, orientation,
  assetVariant, plantingBed=null, plantedRestriction=null, elevated=false, ranges=treeArchetypes}) {
  const requested=archetype; archetype=aliases[archetype]??archetype;
  const model=ranges[archetype];
  if(!model)throw new RangeError('Unknown tree archetype');
  variationSeed??=`${archetype}:${position.join(',')}`;
  const random=seededRandom(String(variationSeed));
  maturity=clamp(maturity??(requested==='park' ? .84 : random()),0,1);
  const variation=(range)=>clamp(blend(range,maturity)*(0.96+random()*.08),...range);
  const height=variation(model.height), diameter=variation(model.diameter), trunkDiameter=variation(model.trunk);
  const baseHeight=Math.min(height-1, elevated?Math.max(4.8,height*model.base):height*model.base);
  const canopyOrientation=orientation??random()*Math.PI;
  const tree={units:'meters',archetype,position:[...position],trunkPosition:[...position],maturity,trunkDiameter,height,
    canopy:{dimensions:[diameter,diameter*model.aspect*(.96+random()*.08),height-baseHeight],shape:model.shape,baseHeight,orientation:canopyOrientation},
    plantingBed,collision:{kind:'circle',center:[...position],radius:trunkDiameter/2},permanentRestriction:plantedRestriction,
    assetVariant:assetVariant??archetype,variationSeed};
  return {...tree,canopyGeometry:write(canopyFootprint(tree)),trunkGeometry:write(point(position).buffer(trunkDiameter/2))};
}

export function canopyFootprint(tree){
  const {position,canopy}=tree, [w,h]=canopy.dimensions, angle=canopy.orientation??0;
  const c=Math.cos(angle),s=Math.sin(angle);
  const vertices=Array.from({length:32},(_,i)=>{
    const a=i*Math.PI/16;
    const scallop=canopy.shape==='weeping'?1+.07*Math.cos(a*6):canopy.shape==='tapered'?1+.08*Math.cos(a*8):1;
    const x=Math.cos(a)*w/2*scallop,y=Math.sin(a)*h/2*scallop;
    return [position[0]+x*c-y*s,position[1]+x*s+y*c];
  });
  return polygon(vertices);
}

export function legacyPlazaTree(record, variationSeed) {
  const tree=treeRecord({position:record.center,variationSeed,plantingBed:record.geometry??null,plantedRestriction:record.geometry??null});
  const adapted={...tree,canopy:{...tree.canopy,dimensions:[record.canopyDiameter,record.canopyDiameter,tree.canopy.dimensions[2]]}};
  return {...adapted,canopyGeometry:write(canopyFootprint(adapted))};
}

// Existing paved tree wells are already validated with the surrounding furniture.
export function pavedTree(item,seed,road,{street=false}={}){
  const maturity=clamp((item.canopyDiameter-2)/5,0,1);
  const plantingBed=write(item.shape);
  let tree=treeRecord({position:item.center,archetype:street?'columnar':'broadCanopy',maturity:street?maturity:Math.min(.3,maturity*.35),variationSeed:seed+':'+item.center.join(','),plantingBed,plantedRestriction:plantingBed,elevated:true});
  if(tree.canopy.baseHeight<2.5||road&&tree.canopy.baseHeight<4.5&&canopyFootprint(tree).intersects(road)){
    tree=treeRecord({position:item.center,archetype:'columnar',maturity,variationSeed:seed+':'+item.center.join(','),plantingBed,plantedRestriction:plantingBed,elevated:true});
  }
  return {...item,tree,canopyDiameter:tree.canopy.dimensions[0]};
}
