import React, { useId, useMemo } from 'react';
import { Footprint } from './Footprint.jsx';
import { architecturalOverlayPrimitives, architecturalOverlayStyles, svgOverlayStyle } from './city/plaza-architectural-overlay.js';

export const semanticOverlays = [
  ['pedestrian', 'Pedestrian zones'],
  ['crossings', 'Crossings'],
  ['robot', 'Robot clearance'],
  ['parkAccess', 'Park access'],
  ['plazas', 'Plazas and greenspaces'],
  ['buildingUse', 'Building uses'],
  ['buildingAccess', 'Building entrances'],
];

const legend = {
  pedestrian: [['pedestrian', 'Pedestrian zone'], ['coastalSidewalk', 'Waterfront sidewalk'], ['parkSidewalk', 'Park sidewalk'], ['curb', 'Curb']],
  robot: [['reachable', 'Largest robot-connected area'], ['isolated', 'Other clear areas']],
  crossings: [['crossing', 'Crossing with clearance'], ['failed', 'Crossing without clearance']],
  parkAccess: [['parkPath', 'Park path'], ['parkUnlinked', 'Path without robot access'], ['entrance', 'Park entrance']],
  plazas: [['plaza', 'Walkable plaza'], ['greenspace', 'Fenced greenspace'], ['plazaSidewalk', 'Street-facing sidewalk'],
    ['plazaWait', 'Plaza waiting point']],
  buildingUse: [['zoneResidential', 'Residential'], ['zoneOffice', 'Office'],
    ['zoneCommercial', 'Commercial'], ['zoneMixed', 'Mixed-use']],
  buildingAccess: [['doorResidential', 'Residential entrance'], ['doorOffice', 'Office entrance'],
    ['doorCommercial', 'Shop entrance'], ['doorShared', 'Shared entrance'], ['deliveryPoint', 'Robot delivery point'],
    ['noBuildingAccess', 'No public entrance found']],
  ramps: [['ramp', 'Ramp location']],
};

const coords = points => points.map(([x, y]) => x.toFixed(3) + ' ' + y.toFixed(3)).join('L');
const linePath = points => points.length ? 'M' + coords(points) : '';

export function geometryPath(geometry) {
  if (geometry.type === 'GeometryCollection') return geometry.geometries.map(geometryPath).join('');
  if (geometry.type === 'MultiPolygon') return geometry.coordinates.flat()
    .filter(ring => ring.length).map(ring => linePath(ring) + 'Z').join('');
  if (geometry.type === 'Polygon') return geometry.coordinates
    .filter(ring => ring.length).map(ring => linePath(ring) + 'Z').join('');
  if (geometry.type === 'MultiLineString') return geometry.coordinates.map(linePath).join('');
  return geometry.type === 'LineString' ? linePath(geometry.coordinates) : '';
}

const furnitureLabels = {
  bench: 'Bench', tree: 'Tree and planting well', streetlight: 'Streetlight', trafficLight: 'Traffic signal pole',
  busShelter: 'Bus shelter', busStopSign: 'Bus stop sign', trashBin: 'Trash bin', bikeRack: 'Bike rack', hydrant: 'Fire hydrant',
  tableSet: 'Table and chairs', sculpture: 'Sculpture', fountain: 'Fountain', bollard: 'Bollard', kiosk: 'Kiosk',
  planter: 'Planter', sign: 'Wayfinding sign',
};

export function StreetFurniture({ items, highlight, showCanopies=true }) {
  const paths = useMemo(() => {
    const footprints = {};
    let canopies = '';
    const crowns={},trunks=[];
    for (const { kind, geometry, center: [x, y], canopyDiameter, fixtureStyle, assetVariant, tree } of items) {
      const key = kind + ':' + (fixtureStyle?.color ?? '') + ':' + (assetVariant ?? '');
      footprints[key] ??= { kind, assetVariant, color: fixtureStyle?.color, d: '' };
      footprints[key].d += geometryPath(geometry);
      if(tree?.canopyGeometry){
        crowns[tree.archetype]=(crowns[tree.archetype]??"")+geometryPath(tree.canopyGeometry);
        trunks.push(geometryPath(tree.trunkGeometry));
      } else if (canopyDiameter) {
        const radius = canopyDiameter / 2;
        const height = tree?.canopy?.dimensions?.[1] / 2 || radius;
        canopies += `M${x - radius} ${y}a${radius} ${height} 0 1 0 ${canopyDiameter} 0a${radius} ${height} 0 1 0 ${-canopyDiameter} 0Z`;
      }
    }
    return { footprints, canopies,crowns,trunks:trunks.join("") };
  }, [items]);
  const opacity = kind => highlight && highlight !== kind ? 0.22 : undefined;
  return <g className="mg-street-furniture">
    {showCanopies&&<g opacity={opacity('tree')}><path className="mg-tree-canopy" d={paths.canopies} /></g>}
    {Object.entries(paths.footprints).map(([key, { kind, assetVariant, color, d }]) =>
      <g key={key} opacity={opacity(kind)}>
        <Footprint className={'mg-furniture-' + kind} d={d} style={color ? { '--fixture': color } : undefined}><title>{assetVariant ? `${furnitureLabels[kind]} (${assetVariant})` : furnitureLabels[kind]}</title></Footprint>
      </g>)}
    <g opacity={opacity("tree")}>{showCanopies&&Object.entries(paths.crowns).map(([kind,d])=><path key={kind} className={"mg-vegetation-crown mg-crown-"+kind} d={d}/>)}<path className="mg-vegetation-trunk" d={paths.trunks}/></g>
  </g>;
}

const furnitureIcons = {
  busShelter: <><path d="M2 5h20v3H2zM4 8v11m16-11v11M6 15h12" fill="none" strokeWidth="2" /></>,
  busStopSign: <><rect x="6" y="2" width="12" height="9" rx="2" /><path d="M12 11v9" strokeWidth="2" /></>,
  bench: <path d="M3 6h18v5H3zM3 13h18v3H3zM5 16v3m14-3v3" />,
  tree: <><circle className="mg-key-canopy" cx="12" cy="9" r="7" /><rect x="10" y="10" width="4" height="7" /></>,
  streetlight: <path d="M8 19V5c0-2 2-3 4-3h7v3h-7c-1 0-2 1-2 2v12z" />,
  trashBin: <path d="M7 7h10l-1 12H8zM6 4h12v2H6zM10 2h4v2h-4z" />,
  bikeRack: <path d="M5 18V8a3 3 0 0 1 6 0v10m2 0V8a3 3 0 0 1 6 0v10" fill="none" strokeWidth="2" />,
  hydrant: <path d="M9 19v-5H6v-3h3V7h6v4h3v3h-3v5zM8 6a4 4 0 0 1 8 0z" />,
  tableSet: <><circle cx="12" cy="10.5" r="4" /><rect x="9.5" y="0.5" width="5" height="4" />
    <rect x="9.5" y="16.5" width="5" height="4" /><rect x="2" y="8" width="4" height="5" />
    <rect x="18" y="8" width="4" height="5" /></>,
  sculpture: <><rect x="5" y="14" width="14" height="5" /><path d="M8 14l5-13 5 13z" /></>,
  fountain: <><circle cx="12" cy="10.5" r="8" /><circle cx="12" cy="10.5" r="4" fill="none" stroke="#e3f4fa" strokeWidth="1.5" />
    <circle cx="12" cy="10.5" r="1.5" fill="#e3f4fa" /></>,
  bollard: <><rect x="10" y="3" width="4" height="16" rx="1.5" /><path d="M6 19h12" fill="none" strokeWidth="1.5" /></>,
  planter: <><rect x="2" y="7" width="20" height="8" rx="1" /><circle cx="7" cy="11" r="2.5" fill="#b4d38a" />
    <circle cx="12" cy="11" r="2.5" fill="#b4d38a" /><circle cx="17" cy="11" r="2.5" fill="#b4d38a" /></>,
  sign: <><path d="M11 2h2v17h-2zM4 4h13l3 3-3 3H4zM20 12H7l-3 3 3 3h13z" /></>,
  kiosk: <><rect x="3" y="5" width="18" height="13" /><path d="M3 4h18v5H3z" fill="#e8d7b4" />
    <path d="M7 10h10v4H7z" fill="#f3e2c4" /></>,
  trafficLight: <><path d="M12 10v9m-4 0h8" fill="none" strokeWidth="2" />
    <rect className="mg-key-signal" x="8" y="1" width="8" height="12" rx="2" />
    <circle className="mg-signal-red" cx="12" cy="4" r="1.2" /><circle className="mg-signal-amber" cx="12" cy="7" r="1.2" />
    <circle className="mg-signal-green" cx="12" cy="10" r="1.2" /></>,
};

export function StreetFurnitureLegend({ items, highlight, onHighlight, plazaStats }) {
  if (!items.length) return null;
  const counts = {};
  for (const { kind } of items) counts[kind] = (counts[kind] ?? 0) + 1;
  const labels = Object.entries(furnitureLabels).filter(([kind]) => {
    if (['busShelter', 'busStopSign'].includes(kind)) return counts[kind];
    if (['planter', 'sign'].includes(kind)) return plazaStats?.some(plaza => plaza.archetype);
    return plazaStats || !['tableSet', 'sculpture', 'fountain', 'bollard', 'kiosk'].includes(kind);
  });
  const plazaArea = plazaStats?.reduce((total, plaza) => total + plaza.area, 0) ?? 0;
  const occupiedArea = plazaStats?.reduce((total, plaza) => total + plaza.occupiedArea, 0) ?? 0;
  return <>
    <section className="mg-furniture-key" aria-label="Furniture key">
    {labels.map(([kind, label]) =>
      <button type="button" key={kind} disabled={!counts[kind]} aria-pressed={highlight === kind}
        title={'Highlight ' + label.toLowerCase()}
        onClick={() => onHighlight(highlight === kind ? null : kind)}>
        <svg className={'mg-furniture-icon mg-furniture-' + kind} viewBox="0 0 24 21" aria-hidden="true">{furnitureIcons[kind]}</svg>
        <span>{label}</span><span className="mg-furniture-count">
          {counts[kind]?.toLocaleString() ?? '0'}
        </span>
      </button>)}
    </section>
    {plazaArea > 0 && <div className="agent-metrics">
      <span>{plazaStats.filter(plaza => plaza.itemCount).length}/{plazaStats.length} furnished plazas</span>
      <span>{items.filter(item => item.context === 'plaza').length} plaza furniture items</span>
      {plazaStats.some(plaza => plaza.moduleCount !== undefined) && <span>{plazaStats.reduce((total, plaza) => total + (plaza.moduleCount ?? 0), 0)} complete furniture modules</span>}
      <span>{(100 * occupiedArea / plazaArea).toFixed(1)}% plaza footprint coverage</span>
      {plazaStats.some(plaza => plaza.operatingArea !== undefined) && <span>
        {(100 * plazaStats.reduce((total, plaza) => total + (plaza.operatingArea ?? plaza.occupiedArea), 0) / plazaArea).toFixed(1)}% occupied with seated users and bicycles
      </span>}
    </div>}
  </>;
}

const plazaZoneLabels = {
  facade: 'Facade', streetTransition: 'Street transition', activity: 'Activity', focal: 'Focal',
  openSpace: 'Reserved open space', circulation: 'Reserved circulation', occupancy: 'Furniture in use',
  unlinked: 'Entrance without a reserved sidewalk route', mainAxis: 'Architectural axis', entranceAxis: 'Entrance axis', frontage: 'Continuous frontage', module: 'Furniture module',
};

export function PlazaDesignOverlay({ semantics, overlays }) {
  const { plazaDesigns, streetFurniture } = semantics;
  const zones = useMemo(() => {
    const result = {};
    for (const design of plazaDesigns) {
      for (const [kind, shape] of Object.entries(design.zones)) {
        result[kind] = (result[kind] ?? '') + geometryPath(shape);
      }
    }
    result.occupancy = streetFurniture.filter(item => item.context === 'plaza' && item.occupiedGeometry)
      .map(item => geometryPath(item.occupiedGeometry)).join('');
    return result;
  }, [plazaDesigns, streetFurniture]);
  const architecturalPrimitives = useMemo(() => plazaDesigns.flatMap(architecturalOverlayPrimitives), [plazaDesigns]);
  if (!overlays.plazaArchetypes && !overlays.plazaZones && !overlays.plazaCirculation && !overlays.plazaAxes && !overlays.plazaModules && !overlays.plazaComposition && !overlays.civicSectors && !overlays.architecturalRooms) return null;
  return <g className="mg-plaza-design-overlay" pointerEvents="none">
    {overlays.architecturalRooms && architecturalPrimitives.map(primitive => {
      const style = architecturalOverlayStyles[primitive.style], presentation = svgOverlayStyle(style);
      if (primitive.text) return <text key={primitive.id} x={primitive.at[0]} y={primitive.at[1]} textAnchor="middle"
        style={presentation}>{primitive.text}</text>;
      if (primitive.at) return <circle key={primitive.id} cx={primitive.at[0]} cy={primitive.at[1]} r={style.radius}
        style={presentation}><title>{primitive.title}</title></circle>;
      return <path key={primitive.id} d={geometryPath(primitive.geometry)} fillRule="evenodd" style={presentation}>
        {primitive.title && <title>{primitive.title}</title>}
      </path>;
    })}
    {overlays.civicSectors && plazaDesigns.filter(design => design.civic).map(design => <g key={design.plazaId}>
      {design.civic.sectors.map(sector => <g key={sector.id}>
        <Footprint className={'mg-civic-sector mg-civic-sector-' + sector.use} d={geometryPath(sector.geometry)} />
        {sector.area > 12 && <text className="mg-civic-sector-label" x={sector.labelAt[0]} y={sector.labelAt[1]} textAnchor="middle">{sector.use}</text>}
      </g>)}
      {design.civic.grids.flatMap(grid => grid.stations.map(station =>
        <circle key={grid.name + station.index} cx={station.at[0]} cy={station.at[1]} r="0.45"
          className={station.installed ? 'mg-civic-tree-installed' : 'mg-civic-tree-omitted'} />))}
      <Footprint className="mg-design-zone mg-design-circulation" d={geometryPath(design.civic.radialCorridors)} />
    </g>)}
    {overlays.plazaZones && ['facade', 'streetTransition', 'activity', 'focal', 'openSpace'].map(kind =>
      <Footprint key={kind} className={'mg-design-zone mg-design-' + kind} d={zones[kind] ?? ''} />)}
    {overlays.plazaCirculation && <>
      <Footprint className="mg-design-zone mg-design-circulation" d={zones.circulation ?? ''} />
      <Footprint className="mg-design-zone mg-design-occupancy" d={zones.occupancy ?? ''} />
      <path className="mg-design-route" d={plazaDesigns.flatMap(design => design.circulationRoutes).map(linePath).join('')} />
      {plazaDesigns.flatMap(design => (design.unlinkedEntranceAnchors ?? []).map(([x, y], i) =>
        <circle key={design.plazaId + '-' + i} cx={x} cy={y} r="0.55" className="mg-design-unlinked" />))}
    </>}
    {overlays.plazaAxes && <>
      <path className="mg-design-axis mg-design-mainAxis" d={plazaDesigns.flatMap(design => design.axes?.main ?? []).map(geometryPath).join('')} />
      <path className="mg-design-axis mg-design-entranceAxis" d={plazaDesigns.flatMap(design => design.axes?.entrance ?? []).map(geometryPath).join('')} />
      <path className="mg-design-axis mg-design-frontage" d={plazaDesigns.flatMap(design => design.axes?.frontages ?? []).map(frontage => geometryPath(frontage.geometry)).join('')} />
    </>}
    {overlays.plazaModules && plazaDesigns.flatMap(design => (design.modules ?? []).map(module =>
      <path key={module.id} className="mg-design-module" d={geometryPath(module.geometry)}><title>{module.type} · {module.variant}</title></path>))}
    {overlays.plazaComposition && plazaDesigns.filter(design => design.palette).map(design => <text key={design.plazaId + '-composition'}
      className="mg-design-label" x={design.labelAt[0]} y={design.labelAt[1] + (overlays.plazaArchetypes ? 2.8 : 0)} textAnchor="middle">
      {design.palette.name} · {design.composition.score.total.toFixed(0)}/100
    </text>)}
    {overlays.plazaArchetypes && plazaDesigns.map(design => <text key={design.plazaId}
      className="mg-design-label" x={design.labelAt[0]} y={design.labelAt[1]} textAnchor="middle">
      {design.archetype.split('-').map(word => word[0].toUpperCase() + word.slice(1)).join(' ')}{design.morphology ? ' · ' + design.morphology : ''}
    </text>)}
  </g>;
}

export function PlazaDesignLegend({ overlays }) {
  const kinds = [
    ...(overlays.plazaZones ? ['facade', 'streetTransition', 'activity', 'focal', 'openSpace'] : []),
    ...(overlays.plazaCirculation ? ['circulation', 'occupancy', 'unlinked'] : []),
    ...(overlays.plazaAxes ? ['mainAxis', 'entranceAxis', 'frontage'] : []),
    ...(overlays.plazaModules ? ['module'] : []),
  ];
  return kinds.length ? <div className="agent-metrics" aria-label="Plaza design legend">
    {kinds.map(kind => <span key={kind} className="mg-road-legend">
      <i className={'mg-key mg-design-key mg-design-' + kind} />{plazaZoneLabels[kind]}
    </span>)}
  </div> : null;
}

function Layer({ name, d, outlined }) {
  const Shape = outlined ? Footprint : 'path';
  return <Shape className={'semantic-layer semantic-' + name} fillRule="evenodd" d={d} />;
}

export function CityGroundFeatures({ semantics, showAllParkPaths }) {
  const fenceClip = useId();
  const vacantFenceClip = fenceClip + '-vacant';
  const greenFenceClip = fenceClip + '-greenspace';
  const features = useMemo(() => ({
    parks: semantics.parkRegions.map(park => geometryPath(park.geometry)).join(''),
    parkPaths: geometryPath(showAllParkPaths ? (semantics.parkPathDisplay ?? semantics.surfaces.parkPath) : semantics.smallParkSurface),
    vacant: geometryPath(semantics.surfaces.fencedLot),
    plazas: geometryPath(semantics.surfaces.plaza),
    greenspace: geometryPath(semantics.surfaces.greenspace),
    greenFences: semantics.plazaCandidates.filter(space => space.fence).map(space => geometryPath(space.fence)).join(''),
    fences: semantics.vacantLots.filter(lot => lot.fence).map(lot => geometryPath(lot.fence)).join(''),
    parkSidewalk: geometryPath(semantics.surfaces.parkSidewalk),
    parkFences: geometryPath(semantics.parkFences),
    parkFenceSurface: geometryPath(semantics.surfaces.parkFence),
    sidewalks: geometryPath(semantics.surfaces.coastalSidewalk),
    parking: geometryPath(semantics.surfaces.parkingLot),
    stalls: semantics.parkingLots.flatMap(site => site.stalls).map(geometryPath).join(''),
  }), [semantics, showAllParkPaths]);
  return <g className="mg-ground-features">
    <path className="mg-parks" d={features.parks} fillRule="evenodd" />
    <Footprint className="mg-small-park-path" d={features.parkPaths} />
    <path className="mg-vacant-lot" d={features.vacant} fillRule="evenodd" />
    <path className="mg-parking-lot" d={features.parking} fillRule="evenodd" />
    <Footprint className="mg-parking-stalls" d={features.stalls} />
    <path className="mg-plaza" d={features.plazas} fillRule="evenodd" />
    <path className="mg-greenspace" d={features.greenspace} fillRule="evenodd" />
    <clipPath id={greenFenceClip}><path d={features.greenspace} clipRule="evenodd" /></clipPath>
    <path className="mg-fence mg-vacant-fence" d={features.greenFences} clipPath={'url(#' + greenFenceClip + ')'} />
    {!semantics.watersideWalkways && <Footprint className="mg-coastal-sidewalk" d={features.sidewalks} />}
    <path className="mg-park-sidewalk" d={features.parkSidewalk} fillRule="evenodd" />
    <clipPath id={vacantFenceClip}><path d={features.vacant} clipRule="evenodd" /></clipPath>
    <path className="mg-fence mg-vacant-fence" d={features.fences} clipPath={'url(#' + vacantFenceClip + ')'} />
    <clipPath id={fenceClip}><path d={features.parkFenceSurface} clipRule="evenodd" /></clipPath>
    <path className="mg-fence" d={features.parkFences} clipPath={'url(#' + fenceClip + ')'} />
  </g>;
}

const zoneStyles = {
  residential: 'zoneResidential', office: 'zoneOffice', commercial: 'zoneCommercial', 'mixed-use': 'zoneMixed',
};
const doorStyles = { residential: 'doorResidential', office: 'doorOffice', commercial: 'doorCommercial' };

export function BuildingOverlays({ buildings, overlays }) {
  const paths = useMemo(() => {
    const zones = { zoneResidential: '', zoneOffice: '', zoneCommercial: '', zoneMixed: '' };
    const doors = { doorResidential: '', doorOffice: '', doorCommercial: '', doorShared: '' };
    let unavailable = '', deliveryPoints = '';
    for (const building of buildings) {
      const outline = geometryPath(building.geometry);
      zones[zoneStyles[building.use]] += outline;
      if (!building.entrances.length) unavailable += outline;
      for (const entrance of building.entrances) {
        const style = entrance.serves.length > 1 ? 'doorShared' : doorStyles[entrance.serves[0]];
        doors[style] += linePath(entrance.door);
        if (entrance.deliveryPoint) deliveryPoints += linePath([entrance.deliveryPoint]) + 'h0.001';
      }
    }
    return { zones, doors, unavailable, deliveryPoints };
  }, [buildings]);

  return <>
    {overlays.buildingUse && Object.entries(paths.zones).map(([name, d]) => <Layer key={name} name={name} d={d} />)}
    {overlays.buildingAccess && <>
      <Footprint className="semantic-noBuildingAccess" d={paths.unavailable} />
      {Object.entries(paths.doors).map(([name, d]) => <path key={name} className={'semantic-door semantic-' + name} d={d} />)}
      <path className="semantic-deliveryPoint" d={paths.deliveryPoints} />
    </>}
  </>;
}

export function PedestrianOverlays({ semantics, overlays }) {
  const curbClip = useId();
  const paths = useMemo(() => {
    const { surfaces, curbs, connectivity, crossings, parkPathComponents, pedestrianBridges } = semantics;
    const polygons = records => records.map(item => geometryPath(item.geometry)).join('');
    return {
      pedestrian: geometryPath(surfaces.pedestrian), curbs: curbs.map(geometryPath).join(''),
      pavement: geometryPath(surfaces.road) + geometryPath(surfaces.crossing),
      coastalSidewalks: geometryPath(surfaces.coastalSidewalk),
      parkSidewalk: geometryPath(surfaces.parkSidewalk),
      parkPaths: geometryPath(surfaces.parkPath),
      unlinkedPaths: polygons(parkPathComponents.filter(item => !item.robotAccessible)),
      largest: polygons(connectivity.robotComponents.slice(0, 1)),
      isolated: polygons(connectivity.robotComponents.slice(1)),
      crossings: polygons(crossings.filter(item => item.robotAccessible)),
      driveways: geometryPath(surfaces.drivewayCrossing),
      failed: polygons(crossings.filter(item => !item.robotAccessible)),
      bridges: polygons(pedestrianBridges),
    };
  }, [semantics]);
  return <g className="mg-semantic-overlays">
    {(overlays.buildingUse || overlays.buildingAccess) && <BuildingOverlays buildings={semantics.buildings} overlays={overlays} />}
    {overlays.pedestrian && <>
      <Layer name="pedestrian" d={paths.pedestrian} />
      <Layer name="coastalSidewalk" d={paths.coastalSidewalks} />
      <Layer name="parkSidewalk" d={paths.parkSidewalk} />
      <clipPath id={curbClip}><path d={paths.pavement} clipRule="evenodd" /></clipPath>
      <path className="semantic-layer semantic-curb" d={paths.curbs} clipPath={'url(#' + curbClip + ')'} />
      <Layer outlined name="bridge" d={paths.bridges} />
    </>}
    {overlays.parkAccess && <>
      <Layer name="parkPath" d={paths.parkPaths} />
      <Layer name="parkUnlinked" d={paths.unlinkedPaths} />
    </>}
    {overlays.robot && <>
      <Layer name="reachable" d={paths.largest} />
      <Layer name="isolated" d={paths.isolated} />
    </>}
    {overlays.crossings && <>
      <Layer outlined name="crossing" d={paths.crossings} />
      <Layer outlined name="failed" d={paths.failed} />
      <Layer name="driveway" d={paths.driveways} />
    </>}
    {overlays.plazas && semantics.plazaCandidates.map(({ id, area, geometry, streetSidewalk, use, waitingPoint, furniture }) =>
      <g key={id}>
        <Layer name="plazaSidewalk" d={geometryPath(streetSidewalk)} />
        <Footprint className={'semantic-layer semantic-' + use}
          d={geometryPath(geometry)}>
          <title>{use === 'plaza' ? 'Plaza' : 'Fenced greenspace'} {id} · {Math.round(area)} m²</title>
        </Footprint>
        {waitingPoint &&
          <circle className="semantic-plazaWait" cx={waitingPoint[0]} cy={waitingPoint[1]} r="1.15">
            <title>Possible waiting point for candidate {id}</title>
          </circle>}
      </g>)}
    {overlays.ramps && semantics.crossings.flatMap(({ id, ends }) =>
      ends.map(({ ramp }, i) => <circle key={id + '-' + i} className="semantic-ramp"
        cx={ramp.point[0]} cy={ramp.point[1]} r="0.85"><title>Crossing {id} ramp location</title></circle>))}
    {overlays.parkAccess && semantics.parkEntrances.map(entrance =>
      <g key={entrance.id} className={entrance.robotAccessible ? 'semantic-entrance' : 'semantic-failed'}>
        <path d={linePath(entrance.centerline)} fill="none" strokeWidth="0.65" />
        <circle cx={entrance.threshold[0]} cy={entrance.threshold[1]} r="1.35">
          <title>Entrance {entrance.id} · {entrance.robotAccessible ? 'robot accessible' : 'insufficient access'}</title>
        </circle>
      </g>)}
  </g>;
}

export function PedestrianDiagnostics({ semantics, overlays }) {
  const { connectivity, crossings, parkEntrances, pedestrianBridges, validation, robot } = semantics;
  const accessible = items => items.filter(item => item.robotAccessible).length;
  const geometryIssues = validation.invalidPolygons.length + validation.overlappingSurfaces.length;
  return <>
    <div className="agent-metrics" aria-label="Overlay legend">
      {Object.entries(legend).flatMap(([id, items]) => overlays[id] ? items : []).map(([key, label]) =>
        <span key={key} className="mg-road-legend"><i className={'mg-key semantic-key semantic-' + key} />{label}</span>)}
      {overlays.crossings && semantics.drivewayCrossings.length > 0 && <span className="mg-road-legend">
        <i className="mg-key semantic-key semantic-driveway" />Driveway · check for vehicles
      </span>}
      {overlays.pedestrian && pedestrianBridges.length > 0 && <span className="mg-road-legend">
        <i className="mg-key semantic-key semantic-bridge" />Pedestrian bridge paths
      </span>}
    </div>
    <div className="agent-metrics">
      {overlays.robot && <span>{Math.round(connectivity.robotCenterArea).toLocaleString()} m² clear · {robot.requiredClearanceMeters.toFixed(2)} m turning width</span>}
      {(overlays.robot || overlays.pedestrian) && pedestrianBridges.length > 0 &&
        <span>{accessible(pedestrianBridges)}/{pedestrianBridges.length} bridge paths with clearance</span>}
      {overlays.crossings && <span>{accessible(crossings)}/{crossings.length} crossings with clearance</span>}
      {overlays.crossings && semantics.drivewayCrossings.length > 0 &&
        <span>{accessible(semantics.drivewayCrossings)}/{semantics.drivewayCrossings.length} driveways with clearance</span>}
      {overlays.plazas && <span>{semantics.plazaCandidates.filter(space => space.use === 'plaza').length} plazas · {semantics.plazaCandidates.filter(space => space.use === 'greenspace').length} fenced greenspaces · {semantics.removedBuildingCount} replaced buildings</span>}
      {overlays.buildingAccess && <>
        <span>{semantics.buildings.filter(building => building.entrances.length).length}/{semantics.buildings.length} buildings with public entrances</span>
        <span>{accessible(semantics.buildings.flatMap(building => building.entrances))} robot delivery points</span>
      </>}
      {overlays.parkAccess && <span>{accessible(parkEntrances)}/{parkEntrances.length} entrances with clearance</span>}
    </div>
    <details className="agent-settings">
      <summary>Geometry checks</summary>
      <div className="agent-metrics">
        <span>{geometryIssues} surface errors · {validation.inputPolygonIssues.length} source polygon repairs or drops</span>
        <span>{validation.disconnectedCrossings.length} disconnected crossings</span>
        <span>{validation.inaccessibleParkPathComponents.length} disconnected park paths · {validation.parksWithoutPaths.length} park regions without paths</span>
        <span>{connectivity.robotComponents.length} robot-connected areas · {Math.round(connectivity.largestRobotComponentShare * 100)}% of clear area in the largest</span>
      </div>
    </details>
  </>;
}
