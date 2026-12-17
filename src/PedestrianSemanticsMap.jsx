import React, { useId, useMemo } from 'react';
import { Footprint } from './Footprint.jsx';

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
  pedestrian: [['pedestrian', 'Pedestrian zone'], ['coastalSidewalk', 'Coastal sidewalk'], ['parkSidewalk', 'Park sidewalk'], ['curb', 'Curb']],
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
  bench: 'Bench', tree: 'Tree and planting well', streetlight: 'Streetlight', trafficLight: 'Traffic light',
  trashBin: 'Trash bin', bikeRack: 'Bike rack', hydrant: 'Fire hydrant',
};

export function StreetFurniture({ items, signals, highlight }) {
  const paths = useMemo(() => {
    const footprints = {};
    let canopies = '';
    for (const { kind, geometry, center: [x, y], canopyDiameter } of items) {
      footprints[kind] = (footprints[kind] ?? '') + geometryPath(geometry);
      if (canopyDiameter) {
        const radius = canopyDiameter / 2;
        canopies += `M${x - radius} ${y}a${radius} ${radius} 0 1 0 ${canopyDiameter} 0a${radius} ${radius} 0 1 0 ${-canopyDiameter} 0Z`;
      }
    }
    const heads = { housing: '', red: '', amber: '', green: '' };
    for (const { heads: signalHeads } of signals) {
      for (const { center: [x, y], bearingRadians } of signalHeads) {
        const transverse = [-Math.sin(bearingRadians), Math.cos(bearingRadians)];
        const along = offset => [x + transverse[0] * offset, y + transverse[1] * offset];
        heads.housing += linePath([along(-0.28), along(0.28)]);
        heads.red += linePath([along(-0.22)]) + 'h0.001';
        heads.amber += linePath([[x, y]]) + 'h0.001';
        heads.green += linePath([along(0.22)]) + 'h0.001';
      }
    }
    return { footprints, canopies, heads };
  }, [items, signals]);
  const opacity = kind => highlight && highlight !== kind ? 0.22 : undefined;
  return <g className="mg-street-furniture">
    <g opacity={opacity('tree')}><path className="mg-tree-canopy" d={paths.canopies} /></g>
    {Object.entries(paths.footprints).map(([kind, d]) =>
      <g key={kind} opacity={opacity(kind)}>
        <Footprint className={'mg-furniture-' + kind} d={d}><title>{furnitureLabels[kind]}</title></Footprint>
      </g>)}
    <g className="mg-signal-heads" opacity={opacity('trafficLight')}>
      {Object.entries(paths.heads).map(([part, d]) => <path key={part} className={'mg-signal-' + part} d={d} />)}
    </g>
  </g>;
}

const furnitureIcons = {
  bench: <path d="M3 6h18v5H3zM3 13h18v3H3zM5 16v3m14-3v3" />,
  tree: <><circle className="mg-key-canopy" cx="12" cy="9" r="7" /><rect x="10" y="10" width="4" height="7" /></>,
  streetlight: <path d="M8 19V5c0-2 2-3 4-3h7v3h-7c-1 0-2 1-2 2v12z" />,
  trashBin: <path d="M7 7h10l-1 12H8zM6 4h12v2H6zM10 2h4v2h-4z" />,
  bikeRack: <path d="M5 18V8a3 3 0 0 1 6 0v10m2 0V8a3 3 0 0 1 6 0v10" fill="none" strokeWidth="2" />,
  hydrant: <path d="M9 19v-5H6v-3h3V7h6v4h3v3h-3v5zM8 6a4 4 0 0 1 8 0z" />,
  trafficLight: <><rect className="mg-key-signal" x="2" y="5" width="20" height="10" rx="3" />
    <circle className="mg-signal-red" cx="6" cy="10" r="2" /><circle className="mg-signal-amber" cx="12" cy="10" r="2" />
    <circle className="mg-signal-green" cx="18" cy="10" r="2" /></>,
};

export function StreetFurnitureLegend({ items, signals, highlight, onHighlight }) {
  if (!items.length && !signals.length) return null;
  const counts = { trafficLight: signals.length };
  for (const { kind } of items) if (kind !== 'trafficLight') counts[kind] = (counts[kind] ?? 0) + 1;
  return <section className="mg-furniture-key" aria-label="Street furniture key">
    {Object.entries(furnitureLabels).map(([kind, label]) =>
      <button type="button" key={kind} disabled={!counts[kind]} aria-pressed={highlight === kind}
        title={kind === 'trafficLight' ? 'Highlight signalized junctions' : 'Highlight ' + label.toLowerCase()}
        onClick={() => onHighlight(highlight === kind ? null : kind)}>
        <svg className={'mg-furniture-icon mg-furniture-' + kind} viewBox="0 0 24 21" aria-hidden="true">{furnitureIcons[kind]}</svg>
        <span>{label}</span><span className="mg-furniture-count">
          {counts[kind]?.toLocaleString() ?? '0'}{kind === 'trafficLight' && ' junctions'}
        </span>
      </button>)}
  </section>;
}

function Layer({ name, d, outlined }) {
  const Shape = outlined ? Footprint : 'path';
  return <Shape className={'semantic-layer semantic-' + name} fillRule="evenodd" d={d} />;
}

export function CityGroundFeatures({ semantics }) {
  const fenceClip = useId();
  const vacantFenceClip = fenceClip + '-vacant';
  const greenFenceClip = fenceClip + '-greenspace';
  const features = useMemo(() => ({
    parks: semantics.parkRegions.map(park => geometryPath(park.geometry)).join(''),
    smallParkPaths: geometryPath(semantics.smallParkSurface),
    vacant: geometryPath(semantics.surfaces.fencedLot),
    plazas: geometryPath(semantics.surfaces.plaza),
    greenspace: geometryPath(semantics.surfaces.greenspace),
    greenFences: semantics.plazaCandidates.filter(space => space.fence).map(space => geometryPath(space.fence)).join(''),
    fences: semantics.vacantLots.filter(lot => lot.fence).map(lot => geometryPath(lot.fence)).join(''),
    parkSidewalk: geometryPath(semantics.surfaces.parkSidewalk),
    parkFences: geometryPath(semantics.parkFences),
    parkFenceSurface: geometryPath(semantics.surfaces.parkFence),
    sidewalks: geometryPath(semantics.surfaces.coastalSidewalk),
  }), [semantics]);
  return <g className="mg-ground-features">
    <path className="mg-parks" d={features.parks} fillRule="evenodd" />
    <Footprint className="mg-small-park-path" d={features.smallParkPaths} />
    <path className="mg-vacant-lot" d={features.vacant} fillRule="evenodd" />
    <path className="mg-plaza" d={features.plazas} fillRule="evenodd" />
    <path className="mg-greenspace" d={features.greenspace} fillRule="evenodd" />
    <clipPath id={greenFenceClip}><path d={features.greenspace} clipRule="evenodd" /></clipPath>
    <path className="mg-fence mg-vacant-fence" d={features.greenFences} clipPath={'url(#' + greenFenceClip + ')'} />
    <Footprint className="mg-coastal-sidewalk" d={features.sidewalks} />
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

function BuildingOverlays({ buildings, overlays }) {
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
    </>}
    {overlays.plazas && semantics.plazaCandidates.map(({ id, area, geometry, streetSidewalk, use, waitingPoint }) =>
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
      {overlays.pedestrian && pedestrianBridges.length > 0 && <span className="mg-road-legend">
        <i className="mg-key semantic-key semantic-bridge" />Pedestrian bridge paths
      </span>}
    </div>
    <div className="agent-metrics">
      {overlays.robot && <span>{Math.round(connectivity.robotCenterArea).toLocaleString()} m² clear · {robot.requiredClearanceMeters.toFixed(2)} m turning width</span>}
      {(overlays.robot || overlays.pedestrian) && pedestrianBridges.length > 0 &&
        <span>{accessible(pedestrianBridges)}/{pedestrianBridges.length} pedestrian bridges with clearance</span>}
      {overlays.crossings && <span>{accessible(crossings)}/{crossings.length} crossings with clearance</span>}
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
