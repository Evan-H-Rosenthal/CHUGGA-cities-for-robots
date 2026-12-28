import { cleanArea, intersection, point, polygon, polygons, readGeometry, spatialIndex, subtract, union, write } from '../../engine/geometry/geometry.js';

const area=(a,b)=>cleanArea(intersection(a,b));
const shapes=geometry=>geometry?polygons(readGeometry(geometry)):[];
const boundsOf=shape=>{const e=shape.getEnvelopeInternal();return {minX:e.getMinX(),minY:e.getMinY(),width:e.getWidth(),height:e.getHeight()};};

export function createParkDataset({city,before,after,model,stageInputs,revision,sourceModified}){
  const metadata={schema:'chugga-park-export/1',seed:city.seed,units:'meters',coordinates:{origin:[0,0],x:'right',y:'down'},
    world:{width:city.width,height:city.height},sourceRevision:revision,sourceModified,stageInputs,robot:after.robot,
    experiment:stageInputs.some(s=>s.roadRefinement)?'Road Network Refinement':stageInputs.some(s=>s.miniParkAlgorithms)?'Mini-park algorithms':stageInputs.some(s=>s.landscapeComposition)?'Landscape Composition':stageInputs.some(s=>s.landscapeRooms)?'Landscape Rooms':'Upstream Civic Centers',
    diagnosticAvailability:'Final geometry, installed vegetation statistics, recorded planner diagnostics and authoritative accessibility results. Candidate-level logs are unavailable where the original planner did not record them.'};
  const mini=(after.miniParkPlans??[]).map(plan=>({id:plan.id,shape:readGeometry(plan.geometry),kind:plan.kind??'mini',plan}));
  const large=(after.largeParkArchitecture??[]).map(plan=>({id:String(plan.id).startsWith('large-park-')?String(plan.id):'large-park-'+plan.id,shape:readGeometry(plan.boundary),kind:'large',plan}));
  const covered=union([...mini,...large].map(p=>p.shape));
  const native=(after.parkRegions??[]).flatMap(region=>polygons(subtract(readGeometry(region.geometry),covered)).filter(p=>p.getArea()>0.1)
    .map((shape,index)=>({id:'park-region-'+region.id+(index?'-'+(index+1):''),kind:'large',shape,plan:null})));
  const fixtures=model?.exportFurniture??after.streetFurniture??[];
  const indexed=(items,geometry)=>spatialIndex(items.map(item=>({item,shape:readGeometry(geometry(item))})),entry=>entry.shape);
  const findFurniture=indexed(fixtures,f=>f.geometry);
  const findBuildings=indexed(after.buildings??[],b=>b.geometry);
  const findCrossings=indexed(after.crossings??[],c=>c.geometry);
  const findClear=indexed(after.connectivity?.robotComponents??[],c=>c.geometry);
  const findPaths=indexed(after.parkPathComponents??[],c=>c.geometry);
  const findCenterlines=indexed((after.parkPathCenterlines??[]).map(geometry=>({geometry})),c=>c.geometry);
  const surfaceIndex=surfaces=>Object.entries(surfaces??{}).filter(([key])=>key!=='streetFurniture').map(([key,g])=>[key,spatialIndex(shapes(g))]);
  const beforeIndex=surfaceIndex(before.surfaces),afterIndex=surfaceIndex(after.surfaces);
  const cropSurfaces=(index,crop)=>Object.fromEntries(index.map(([key,find])=>[key,write(area(crop,union(find(crop))))]));
  const parks=[...mini,...large,...native].map(({id,shape,kind,plan})=>{
    const extent=shape.buffer(12).getEnvelopeInternal();
    const crop=polygon([[Math.max(0,extent.getMinX()),Math.max(0,extent.getMinY())],[Math.min(city.width,extent.getMaxX()),Math.max(0,extent.getMinY())],
      [Math.min(city.width,extent.getMaxX()),Math.min(city.height,extent.getMaxY())],[Math.max(0,extent.getMinX()),Math.min(city.height,extent.getMaxY())]]);
    const entrances=(after.parkEntrances??[]).filter(g=>g.miniParkId===id||(!g.miniParkId&&g.pathProbe&&shape.buffer(.1).covers(point(g.pathProbe))));
    const paths=area(shape,readGeometry(after.parkPathDisplay??before.surfaces.parkPath));
    const clearance=area(shape,union(findClear(shape).map(e=>e.shape)));
    const pathComponents=findPaths(shape).filter(e=>e.shape.intersects(shape)).map(e=>e.item);
    const nearbyFurniture=findFurniture(crop).filter(e=>e.shape.intersects(crop)).map(({item})=>({
      ...item,belongsToPark:item.miniParkId===id||shape.covers(point(item.center)),physicalFootprint:item.geometry,
      occupiedUseFootprint:item.occupiedGeometry??item.geometry,
      robotClearanceFootprint:write(readGeometry(item.occupiedGeometry??item.geometry).buffer((after.robot?.requiredClearanceMeters??0)/2))}));
    const vegetation=(after.largeParkVegetation??[]).find(p=>p.geometry&&area(shape,readGeometry(p.geometry)).getArea()>shape.getArea()*.9);
    const nativePaths=findCenterlines(shape).map(e=>write(intersection(e.shape,shape)));
    const civic=(city.radialCenters??city.civicReservations??[]).find(c=>c.center&&shape.covers(point([c.center.x,c.center.y])));
    const park={id,kind:civic?'civic':kind,algorithm:civic?'Radial civic park':plan?.algorithm??plan?.planner??'Native warped tensor',...(civic&&{civicReservation:civic}),boundary:write(shape),geometry:write(shape),area:shape.getArea(),perimeter:shape.getLength(),
      bounds:boundsOf(shape),crop:boundsOf(crop),entrances,destinations:plan?.destinations??[],facilities:plan?.facilities??[],planner:plan,
      paths:write(paths),...(after.openParkFrontage&&{openFrontage:write(area(shape.buffer(.12),readGeometry(after.openParkFrontage)))}),centerlines:plan?.centerlines??nativePaths,robotCenterSurface:write(clearance),pathComponents,
      vegetation:plan?.vegetation??vegetation??null,furniture:nearbyFurniture,adjacentBuildings:findBuildings(crop).filter(e=>e.shape.intersects(crop)).map(e=>e.item),
      crossings:findCrossings(crop).filter(e=>e.shape.intersects(crop)).map(e=>e.item),beforeSurfaces:cropSurfaces(beforeIndex,crop),afterSurfaces:cropSurfaces(afterIndex,crop),
      robotClearanceContext:write(area(crop,union(findClear(crop).map(e=>e.shape))))};
    park.diagnostics={...(park.openFrontage&&{openFrontageArea:readGeometry(park.openFrontage).getArea()}),pathArea:paths.getArea(),pathCoverage:paths.getArea()/shape.getArea(),robotCenterArea:clearance.getArea(),
      entranceCount:entrances.length,accessibleEntrances:entrances.filter(g=>g.robotAccessible).length,
      destinationCount:park.destinations.length,accessibleDestinations:park.destinations.filter(d=>d.robotAccessible).length,
      vegetation:park.vegetation,plannerValidation:plan?.validation??null,omissions:plan?.omissions??null,
      parallelPairs:plan?.parallelPairs??null,pathLength:plan?.pathLength??union(nativePaths.map(readGeometry)).getLength(),plannerDiagnostics:plan?.layoutDiagnostics??plan?.statistics??null};
    return park;
  });
  return {metadata,parkCount:parks.length,parks,validation:after.validation};
}

export function parkDiagnostics(dataset){
  return {metadata:dataset.metadata,validation:dataset.validation,parks:dataset.parks.map(p=>({id:p.id,kind:p.kind,algorithm:p.algorithm,...p.diagnostics,
    entrances:p.entrances,destinations:p.destinations,pathComponents:p.pathComponents,recordedPlanner:p.planner}))};
}
