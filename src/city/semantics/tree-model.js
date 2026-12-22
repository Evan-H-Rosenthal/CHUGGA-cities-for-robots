// Metric, renderer-independent asset metadata. No tree distribution is performed here.
export const treeArchetypes = {
  ornamental: { height: 5, trunkDiameter: 0.18, canopy: [3.5,3.5,3], canopyBaseHeight: 2, shape: 'rounded' },
  uprightStreet: { height: 9, trunkDiameter: 0.3, canopy: [3,3,6], canopyBaseHeight: 3, shape: 'columnar' },
  spreadingStreet: { height: 13, trunkDiameter: 0.5, canopy: [9,8,8], canopyBaseHeight: 5, shape: 'spreading' },
  park: { height: 19, trunkDiameter: 0.8, canopy: [14,12,12], canopyBaseHeight: 7, shape: 'spreading' },
};

export function treeRecord({position, archetype='ornamental', variationSeed, assetVariant=archetype, plantingBed=null, plantedRestriction=null}) {
  const model=treeArchetypes[archetype];
  if(!model)throw new RangeError('Unknown tree archetype');
  return {units:'meters',archetype,position:[...position],trunkDiameter:model.trunkDiameter,height:model.height,
    canopy:{dimensions:[...model.canopy],shape:model.shape,baseHeight:model.canopyBaseHeight},plantingBed,
    collision:{kind:'circle',center:[...position],radius:model.trunkDiameter/2},permanentRestriction:plantedRestriction,
    assetVariant,variationSeed:variationSeed??`${archetype}:${position.join(',')}`};
}

export function legacyPlazaTree(record, variationSeed) {
  const tree=treeRecord({position:record.center,variationSeed,plantingBed:record.geometry??null,plantedRestriction:record.geometry??null});
  return {...tree,canopy:{...tree.canopy,dimensions:[record.canopyDiameter,record.canopyDiameter,tree.canopy.dimensions[2]]}};
}
