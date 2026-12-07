import React, { useMemo } from 'react';

export const semanticOverlays = [
  ['pedestrian', 'Pedestrian zones'],
  ['crossings', 'Crossings'],
  ['robot', 'Robot clearance'],
  ['parkAccess', 'Park access'],
];

const legend = {
  pedestrian: [['pedestrian', 'Pedestrian zone'], ['coastalSidewalk', 'Coastal sidewalk'], ['curb', 'Curb']],
  robot: [['reachable', 'Largest robot-connected area'], ['isolated', 'Other clear areas']],
  crossings: [['crossing', 'Crossing with clearance'], ['failed', 'Crossing without clearance']],
  parkAccess: [['parkPath', 'Park path'], ['parkUnlinked', 'Path without robot access'], ['entrance', 'Park entrance']],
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
    riverParkPaths: geometryPath(semantics.riverParkSurface),
    plazas: semantics.vacantLots.filter(lot => lot.use === 'plaza'),
    vacant: geometryPath(semantics.surfaces.fencedLot),
    fences: semantics.vacantLots.filter(lot => lot.fence).map(lot => geometryPath(lot.fence)).join(''),
    sidewalks: geometryPath(semantics.surfaces.coastalSidewalk),
    riverPaths: semantics.parkRiverPaths.map(path => geometryPath(path.geometry)).join(''),
  }), [semantics]);
  return <g className="mg-ground-features">
    <path className="mg-parks" d={features.parks} fillRule="evenodd" />
    <path className="mg-small-park-path" d={features.smallParkPaths} fillRule="evenodd" />
    <path className="mg-small-park-path" d={features.riverParkPaths} fillRule="evenodd" />
    <path className="mg-vacant-lot" d={features.vacant} fillRule="evenodd" />
    <path className="mg-coastal-sidewalk" d={features.sidewalks} fillRule="evenodd" />
    <path className="mg-fence" d={features.fences} />
    <path className="mg-park-river-path" d={features.riverPaths} fillRule="evenodd" />
    {features.plazas.map(({ id, labelPoint: [x, y] }) =>
      <text className="mg-plaza-label" key={id} x={x} y={y}>Plaza</text>)}
  </g>;
}

export function PedestrianOverlays({ semantics, overlays }) {
  const paths = useMemo(() => {
    const { surfaces, curbs, connectivity, crossings, parkPathComponents, pedestrianBridges, parkRiverPaths } = semantics;
    const polygons = records => records.map(item => geometryPath(item.geometry)).join('');
    return {
      pedestrian: geometryPath(surfaces.pedestrian), curbs: curbs.map(geometryPath).join(''),
      coastalSidewalks: geometryPath(surfaces.coastalSidewalk),
      parkPaths: geometryPath(surfaces.parkPath),
      unlinkedPaths: polygons(parkPathComponents.filter(item => !item.robotAccessible)),
      largest: polygons(connectivity.robotComponents.slice(0, 1)),
      isolated: polygons(connectivity.robotComponents.slice(1)),
      crossings: polygons(crossings.filter(item => item.robotAccessible)),
      failed: polygons(crossings.filter(item => !item.robotAccessible)),
      bridges: polygons(pedestrianBridges),
      parkRiverPaths: polygons(parkRiverPaths),
    };
  }, [semantics]);
  return <g className="mg-semantic-overlays">
    {overlays.pedestrian && <>
      <Layer name="pedestrian" d={paths.pedestrian} />
      <Layer name="coastalSidewalk" d={paths.coastalSidewalks} />
      <Layer name="curb" d={paths.curbs} />
      <Layer name="bridge" d={paths.bridges} />
    </>}
    {overlays.parkAccess && <>
      <Layer name="parkPath" d={paths.parkPaths} />
      <Layer name="parkUnlinked" d={paths.unlinkedPaths} />
      <Layer name="parkRiverPath" d={paths.parkRiverPaths} />
    </>}
    {overlays.robot && <>
      <Layer name="reachable" d={paths.largest} />
      <Layer name="isolated" d={paths.isolated} />
    </>}
    {overlays.crossings && <>
      <Layer name="crossing" d={paths.crossings} />
      <Layer name="failed" d={paths.failed} />
    </>}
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
  const { connectivity, crossings, parkEntrances, pedestrianBridges, parkRiverPaths, validation, robot } = semantics;
  const accessible = items => items.filter(item => item.robotAccessible).length;
  const geometryIssues = validation.invalidPolygons.length + validation.overlappingSurfaces.length;
  return <>
    <div className="agent-metrics" aria-label="Overlay legend">
      {Object.entries(legend).flatMap(([id, items]) => overlays[id] ? items : []).map(([key, label]) =>
        <span key={key} className="mg-road-legend"><i className={'mg-key semantic-key semantic-' + key} />{label}</span>)}
      {overlays.pedestrian && pedestrianBridges.length > 0 && <span className="mg-road-legend">
        <i className="mg-key semantic-key semantic-bridge" />Pedestrian bridge paths
      </span>}
      {overlays.parkAccess && parkRiverPaths.length > 0 && <span className="mg-road-legend">
        <i className="mg-key semantic-key semantic-parkRiverPath" />River park path
      </span>}
    </div>
    <div className="agent-metrics">
      {overlays.robot && <span>{Math.round(connectivity.robotCenterArea).toLocaleString()} m² clear · {robot.requiredClearanceMeters.toFixed(2)} m turning width</span>}
      {(overlays.robot || overlays.pedestrian) && pedestrianBridges.length > 0 &&
        <span>{accessible(pedestrianBridges)}/{pedestrianBridges.length} pedestrian bridges with clearance</span>}
      {overlays.crossings && <span>{accessible(crossings)}/{crossings.length} crossings with clearance</span>}
      {overlays.parkAccess && <span>{accessible(parkEntrances)}/{parkEntrances.length} entrances with clearance</span>}
      {(overlays.parkAccess || overlays.robot) && parkRiverPaths.length > 0 &&
        <span>{accessible(parkRiverPaths)}/{parkRiverPaths.length} river park paths with clearance</span>}
    </div>
    <details className="agent-settings">
      <summary>Geometry checks</summary>
      <div className="agent-metrics">
        <span>{geometryIssues} surface errors · {validation.inputPolygonIssues.length} source polygon repairs or drops</span>
        <span>{validation.disconnectedCrossings.length} disconnected crossings</span>
        <span>{validation.inaccessibleParkPathComponents.length} disconnected park paths · {validation.parksWithoutPaths.length} park regions without paths</span>
        {validation.riverParksWithoutLink.length > 0 &&
          <span>{validation.riverParksWithoutLink.length} parks without a river connection</span>}
        <span>{connectivity.robotComponents.length} robot-connected areas · {Math.round(connectivity.largestRobotComponentShare * 100)}% of clear area in the largest</span>
      </div>
    </details>
  </>;
}
