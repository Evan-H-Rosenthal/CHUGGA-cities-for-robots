
import React, { useMemo } from 'react';
import { MapViewport } from './StreetViewport.jsx';

export const semanticViews = [
  ['pedestrian', 'Pedestrian surfaces'],
  ['crossings', 'Roads and crossings'],
  ['park-paths', 'Parks and entrances'],
  ['traversability', 'Semantic traversability'],
  ['connectivity', 'Pedestrian connectivity'],
];

const viewLayers = {
  pedestrian: ['water', 'road', 'building', 'pedestrian'],
  crossings: ['water', 'building', 'pedestrian', 'road', 'crossing', 'parkPath'],
  'park-paths': ['water', 'road', 'pedestrian', 'parkGrass', 'parkPath'],
  traversability: ['water', 'road', 'building', 'parkGrass', 'pedestrian', 'parkPath', 'crossing'],
  connectivity: ['water', 'road', 'building', 'parkGrass', 'pedestrian', 'parkPath', 'crossing'],
};
const labels = {
  pedestrian: 'Pedestrian', crossing: 'Crossing', parkGrass: 'Landscaping', parkPath: 'Park path',
  building: 'Building', road: 'Road', water: 'Water', curb: 'Curb', ramp: 'Ramp location',
  entrance: 'Park entrance', reachable: 'Largest robot component', isolated: 'Other robot components',
  blocked: 'No robot clearance', parkUnlinked: 'Park path without robot access',
};
const coords = points => points.map(([x, y]) => x.toFixed(3) + ' ' + y.toFixed(3)).join('L');
const linePath = points => points.length ? 'M' + coords(points) : '';

function path(geometry) {
  if (geometry.type === 'GeometryCollection') return geometry.geometries.map(path).join('');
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

export function PedestrianSemanticsMap({ city, semantics, view }) {
  const paths = useMemo(() => semantics && {
    surfaces: Object.fromEntries(Object.entries(semantics.surfaces).map(([key, geometry]) => [key, path(geometry)])),
    curbs: semantics.curbs.map(path).join(''),
    unlinkedPaths: semantics.parkPathComponents.filter(component => !component.robotAccessible)
      .map(component => path(component.geometry)).join(''),
    largest: semantics.connectivity.robotComponents.slice(0, 1).map(component => path(component.geometry)).join(''),
    isolated: semantics.connectivity.robotComponents.slice(1).map(component => path(component.geometry)).join(''),
  }, [semantics]);
  return <MapViewport width={city.width} height={city.height} mode="mapgenerator semantic-map" baseline>
    {paths && viewLayers[view].map(name => {
      const walkable = ['pedestrian', 'crossing', 'parkPath'].includes(name);
      return <Layer key={name} name={view === 'connectivity' && walkable ? 'blocked' : name}
        d={paths.surfaces[name]} />;
    })}
    {paths && view === 'pedestrian' && <Layer name="curb" d={paths.curbs} />}
    {paths && view === 'park-paths' && <Layer name="parkUnlinked" d={paths.unlinkedPaths} />}
    {paths && view === 'connectivity' && <>
      <Layer name="reachable" d={paths.largest} />
      <Layer name="isolated" d={paths.isolated} />
    </>}
    {semantics && view === 'crossings' && semantics.crossings.flatMap(({ id, ends, connected }) =>
      ends.map(({ ramp }, i) => <circle key={id + '-' + i} className={connected ? 'semantic-ramp' : 'semantic-failed'}
        cx={ramp.point[0]} cy={ramp.point[1]} r="0.9"><title>Crossing {id} ramp location</title></circle>))}
    {semantics && view === 'park-paths' && semantics.parkEntrances.map(entrance =>
      <g key={entrance.id} className={entrance.connected ? 'semantic-entrance' : 'semantic-failed'}>
        <path d={linePath(entrance.centerline)} fill="none" strokeWidth="0.65" />
        <circle cx={entrance.threshold[0]} cy={entrance.threshold[1]} r="1.35">
          <title>Entrance {entrance.id} · {entrance.robotAccessible ? 'robot accessible' : 'insufficient access'}</title>
        </circle>
      </g>)}
  </MapViewport>;
}

export function PedestrianDiagnostics({ semantics, view }) {
  const { connectivity, crossings, parkEntrances, validation, robot } = semantics;
  const legend = view === 'connectivity' ? ['reachable', 'isolated', 'blocked'] : viewLayers[view].concat(
    view === 'pedestrian' ? ['curb'] : view === 'crossings' ? ['ramp'] :
      view === 'park-paths' ? ['entrance', 'parkUnlinked'] : []);
  const accessible = items => items.filter(item => item.robotAccessible).length;
  const geometryIssues = validation.invalidPolygons.length + validation.overlappingSurfaces.length;
  return <>
    {legend.map(name => <span key={name} className="mg-road-legend">
      <i className={'mg-key semantic-key semantic-' + name} />{labels[name]}</span>)}
    <span>{Math.round(connectivity.traversableArea).toLocaleString()} m² traversable</span>
    <span>{(connectivity.largestRobotComponentShare * 100).toFixed(1)}% of clear area in largest component</span>
    <span>{connectivity.rawComponents.length} surface components · {connectivity.robotComponents.length} robot components</span>
    <span>{robot.requiredClearanceMeters.toFixed(2)} m required clearance</span>
    <span>{accessible(crossings)}/{crossings.length} robot-accessible crossings</span>
    <span>{accessible(parkEntrances)}/{parkEntrances.length} robot-accessible park entrances</span>
    <span>{validation.inaccessibleParkPathComponents.length} disconnected park paths · {validation.parksWithoutPaths.length} park regions without paths</span>
    <span>{validation.disconnectedCrossings.length} disconnected crossings</span>
    <span>{geometryIssues} surface errors · {validation.inputPolygonIssues.length} source polygon repairs or drops</span>
  </>;
}
