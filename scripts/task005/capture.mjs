// Isolated projection from the two existing TASK-002 files. No generation calls.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { readGeometry, write, point, polygon, intersection, polygons } from '../../src/engine/geometry/geometry.js';

export function captureSample(directory) {
  const manifest = JSON.parse(readFileSync(directory + '/manifest.json'));
  function snapshot(stage) {
    const bytes = gunzipSync(readFileSync(directory + '/' + stage + '.json.gz'));
    if (createHash('sha256').update(bytes).digest('hex') !== manifest.hashes[stage]) {
      throw Error(stage + ': snapshot fingerprint differs from manifest');
    }
    return JSON.parse(bytes);
  }
  const city = snapshot('clearance');
  const roads = snapshot('roads');
  if (!manifest.complete || manifest.changes || city.seed !== '540810844' || roads.seed !== city.seed ||
      manifest.seed !== city.seed || !roads.provisional || roads.checkpointStage !== 2) {
    throw Error('Expected the complete, clean TASK-002 city and its provisional roads');
  }

  const window = [568, 15, 637, 55];
  const [x, y, right, bottom] = window;
  const frame = polygon([[x,y], [right,y], [right,bottom], [x,bottom]]);
  const crop = geometry => intersection(readGeometry(geometry), frame);
  const areaAt = (geometry, probe) => {
    const area = polygons(crop(geometry)).find(part => part.covers(point(probe)));
    if (!area) throw Error('Missing source area at ' + probe);
    return write(area);
  };
  const find = (items, id) => {
    const matches = items.filter(item => item.id === id);
    if (matches.length !== 1) throw Error('Expected one source record for ' + id);
    return matches[0];
  };
  const street = id => {
    const config = find(city.metricRoads.configurations, id);
    return { id, kind: 'street', oneWay: config.kind === 'oneway', geometry: write(crop(config.centerline)) };
  };
  const lane = id => {
    const item = find(roads.laneLayout.lanes, id);
    if (item.type !== 'travel' || item.centerline.coordinates.length !== 1) throw Error('Unsupported lane ' + id);
    return { id, kind: 'lane', street: item.roadId, direction: item.direction, width: item.width,
      geometry: { type: 'LineString', coordinates: item.centerline.coordinates[0] } };
  };
  const junction = find(roads.intersectionTraffic, 33);
  const incoming = find(junction.approaches.flatMap(a => a.incoming), '33.4-in1');
  const outgoing = find(junction.approaches.flatMap(a => a.outgoing), '33.3-out1');
  const movement = junction.movements.find(m => m.fromLaneId === incoming.id && m.toLaneId === outgoing.id);
  const building = find(city.buildings, 754);
  const door = find(building.entrances, 1);
  const crossing = find(city.crossings, 1113);
  const signal = find(city.streetFurniture, 1113);
  const region = find(city.connectivity.robotComponents, door.robotComponent);
  const sidewalk = (id, at) => ({ id, kind: 'sidewalk', geometry: areaAt(city.surfaces.pedestrian, at) });
  const [a, b] = crossing.ends.map(end => end.probe);
  const entrySide = sidewalk('sidewalk:entry', door.deliveryPoint);
  if (!readGeometry(entrySide.geometry).covers(point(b)) || signal.crosswalk?.id !== crossing.id) {
    throw Error('Source crossing context changed');
  }
  return {
    format: 'city-example', version: 1,
    source: {
      seed: city.seed, checkpoint: manifest.checkpoint, revision: manifest.revision,
      settings: manifest.inputs, hashes: { roads: manifest.hashes.roads, clearance: manifest.hashes.clearance }
    },
    frame: { units: 'meters', ...roads.coordinates, width: city.width, height: city.height, window, elevation: null },
    traffic: { stage: roads.checkpointStage, provisional: roads.provisional },
    clearance: { stage: 6, robot: city.robot },
    features: [
      street('oneway:11'), street('minor:72'),
      { id: 'pavement', kind: 'pavement', geometry: write(crop(city.metricRoads.pavement)) },
      lane(incoming.laneId), lane(outgoing.laneId), lane('minor:72:2:b0'),
      { id: 'turn:33:right', kind: 'movement', from: incoming.laneId, to: outgoing.laneId,
        turn: movement.turn, status: movement.status, geometry: { type: 'LineString', coordinates: movement.path } },
      { id: 'building:754', kind: 'building', geometry: building.geometry, use: building.use },
      { id: 'entrance:754:1', kind: 'entrance', building: 'building:754', sidewalk: entrySide.id,
        threshold: door.threshold, door: door.door, deliveryPoint: door.deliveryPoint,
        robotAccessible: door.robotAccessible, robotCenter: 'robot:' + door.robotComponent },
      entrySide, sidewalk('sidewalk:opposite', a),
      { id: 'crossing:1113', kind: 'crossing', street: 'minor:72', geometry: crossing.geometry,
        ends: [{ sidewalk: 'sidewalk:opposite', probe: a }, { sidewalk: entrySide.id, probe: b }],
        connected: crossing.connected, robotAccessible: crossing.robotAccessible,
        minimumClearanceMeters: crossing.minimumClearanceMeters },
      { id: 'obstacle:1113', kind: 'obstacle', type: signal.kind, center: signal.center,
        crossing: 'crossing:' + signal.crosswalk.id, endIndex: signal.crosswalk.endIndex, geometry: signal.geometry },
      { id: 'robot:' + region.id, kind: 'robotCenter', geometry: areaAt(region.geometry, door.deliveryPoint) }
    ]
  };
}
