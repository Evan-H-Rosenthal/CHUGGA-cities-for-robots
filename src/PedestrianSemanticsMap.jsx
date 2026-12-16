import React, { useMemo } from 'react';

export const semanticOverlays = [
  ['pedestrian', 'Pedestrian zones'],
  ['crossings', 'Crossings'],
  ['robot', 'Robot clearance'],
  ['parkAccess', 'Park access'],
  ['plazas', 'Plaza candidates'],
];

const legend = {
  pedestrian: [['pedestrian', 'Pedestrian zone'], ['coastalSidewalk', 'Coastal sidewalk'], ['parkSidewalk', 'Park sidewalk'], ['curb', 'Curb']],
  robot: [['reachable', 'Largest robot-connected area'], ['isolated', 'Other clear areas']],
  crossings: [['crossing', 'Crossing with clearance'], ['failed', 'Crossing without clearance']],
  parkAccess: [['parkPath', 'Park path'], ['parkUnlinked', 'Path without robot access'], ['entrance', 'Park entrance']],
  plazas: [['plaza', 'Plaza candidate'], ['plazaUnlinked', 'No verified crossing approach'],
    ['plazaApproach', 'Crossing approach'], ['plazaWait', 'Possible waiting point']],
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

function Layer({ name, d }) {
  return <path className={'semantic-layer semantic-' + name} fillRule="evenodd" d={d} />;
}

export function CityGroundFeatures({ semantics }) {
  const features = useMemo(() => ({
    parks: semantics.parkRegions.map(park => geometryPath(park.geometry)).join(''),
    smallParkPaths: geometryPath(semantics.smallParkSurface),
    vacant: geometryPath(semantics.surfaces.fencedLot),
    fences: semantics.vacantLots.filter(lot => lot.fence).map(lot => geometryPath(lot.fence)).join(''),
    parkSidewalk: geometryPath(semantics.surfaces.parkSidewalk),
    parkFences: geometryPath(semantics.parkFences),
    sidewalks: geometryPath(semantics.surfaces.coastalSidewalk),
  }), [semantics]);
  return <g className="mg-ground-features">
    <path className="mg-parks" d={features.parks} fillRule="evenodd" />
    <path className="mg-small-park-path" d={features.smallParkPaths} fillRule="evenodd" />
    <path className="mg-vacant-lot" d={features.vacant} fillRule="evenodd" />
    <path className="mg-coastal-sidewalk" d={features.sidewalks} fillRule="evenodd" />
    <path className="mg-park-sidewalk" d={features.parkSidewalk} fillRule="evenodd" />
    <path className="mg-fence" d={features.fences + features.parkFences} />
  </g>;
}

export function PedestrianOverlays({ semantics, overlays }) {
  const paths = useMemo(() => {
    const { surfaces, curbs, connectivity, crossings, parkPathComponents, pedestrianBridges } = semantics;
    const polygons = records => records.map(item => geometryPath(item.geometry)).join('');
    return {
      pedestrian: geometryPath(surfaces.pedestrian), curbs: curbs.map(geometryPath).join(''),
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
    {overlays.pedestrian && <>
      <Layer name="pedestrian" d={paths.pedestrian} />
      <Layer name="coastalSidewalk" d={paths.coastalSidewalks} />
      <Layer name="parkSidewalk" d={paths.parkSidewalk} />
      <Layer name="curb" d={paths.curbs} />
      <Layer name="bridge" d={paths.bridges} />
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
      <Layer name="crossing" d={paths.crossings} />
      <Layer name="failed" d={paths.failed} />
    </>}
    {overlays.plazas && semantics.plazaCandidates.map(({ id, area, geometry, robotAccessible, approaches, waitingPoint }) =>
      <g key={id}>
        <path className={'semantic-layer semantic-' + (robotAccessible ? 'plaza' : 'plazaUnlinked')}
          fillRule="evenodd" d={geometryPath(geometry)}>
          <title>Plaza candidate {id} · {Math.round(area)} m²{robotAccessible ? '' : ' · no verified crossing approach'}</title>
        </path>
        {approaches.map(({ crossingId, point: [x, y] }) =>
          <rect key={crossingId} className="semantic-plazaApproach" x={x - 0.9} y={y - 0.9} width="1.8" height="1.8">
            <title>Plaza {id} approach from crossing {crossingId}</title>
          </rect>)}
        {robotAccessible && waitingPoint &&
          <circle className="semantic-plazaWait" cx={waitingPoint[0]} cy={waitingPoint[1]} r="1.15">
            <title>Possible waiting point for plaza {id}</title>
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
      {overlays.plazas && <span>{accessible(semantics.plazaCandidates)}/{semantics.plazaCandidates.length} plaza candidates with a crossing approach</span>}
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
