import * as jstsModule from 'jsts';
import { architecturalOverlayPrimitives, architecturalOverlayStyles, ARCHITECTURAL_OVERLAY_VERSION, ACTIVITY_OVERLAY_VERSION } from '../../viewer/plaza-architectural-overlay.js';
import { validateArchitecturalExport } from './plaza-export-validation.js';
import { angularBuffer, edges, intersection, line, lines, point, polygon, polygons, spatialIndex, union, write } from '../../engine/geometry/geometry.js';

const jsts = jstsModule.default ?? jstsModule;
const reader = new jsts.io.GeoJSONReader();
const read = geometry => reader.read(geometry);
const box = (left, top, right, bottom) => polygon([[left, top], [right, top], [right, bottom], [left, bottom]]);
export const PLAZA_SCHEMA = 'chugga-plaza-dataset/1';
export const ARCHITECTURAL_PLAZA_SCHEMA = 'chugga-plaza-dataset/2';
export const ACTIVITY_PLAZA_SCHEMA = 'chugga-plaza-dataset/3';
const boundsFor = shape => {
  const envelope = shape.getEnvelopeInternal();
  return { minX: envelope.getMinX(), minY: envelope.getMinY(), maxX: envelope.getMaxX(), maxY: envelope.getMaxY(),
    width: envelope.getWidth(), height: envelope.getHeight() };
};
const offset = (at, direction, distance) => at.map((value, i) => value + direction[i] * distance);
const recordIndex = (records, field = 'geometry') => spatialIndex(records.filter(record => record[field])
  .map(record => ({ record, shape: read(record[field]) })).filter(item => !item.shape.isEmpty()), item => item.shape);
const nearby = (find, crop) => find(crop).filter(item => item.shape.intersects(crop));
const cropped = (find, crop, field = 'geometry') => nearby(find, crop).flatMap(({ record, shape }) => {
  const part = intersection(shape, crop);
  return part.isEmpty() ? [] : [{ ...record, [field]: write(part), clippedToContext: true, clippedFields: [field] }];
});

function surfaceIndexes(surfaces) {
  return Object.fromEntries(Object.entries(surfaces).map(([key, geometry]) => [key, spatialIndex(polygons(read(geometry)))]));
}
function cropSurfaces(indexes, crop) {
  return Object.fromEntries(Object.entries(indexes).map(([key, find]) =>
    [key, write(union(find(crop).map(shape => intersection(shape, crop))))]));
}

/** Collect only a local context per plaza, but preserve canonical plaza/building/furniture geometry. */
export function createPlazaDataset({ city, before, after, model, stageInputs, revision, sourceModified = null }) {
  const architectural = stageInputs.some(stage => stage.architecturalPlazas);
  const activity = stageInputs.some(stage => stage.activityPlazas);
  const parkArchitecture=stageInputs.some(stage=>stage.largeParkArchitecture);
  if (activity && (!architectural || !model.geometry?.plazaAmenityAllocation)) throw new Error('Activity checkpoint export is missing its citywide amenity allocation. Rerun Step 5.');
  const overlayVersion = activity ? ACTIVITY_OVERLAY_VERSION : ARCHITECTURAL_OVERLAY_VERSION;
  const architecturalSummary = architectural ? validateArchitecturalExport(after, model) : null;
  const metadata = { schemaVersion: activity ? ACTIVITY_PLAZA_SCHEMA : architectural ? ARCHITECTURAL_PLAZA_SCHEMA : PLAZA_SCHEMA,
    experiment: stageInputs.some(stage=>stage.roadRefinement)?'Upstream Civic Centers / Road Network Refinement':stageInputs.some(stage=>stage.miniParkAlgorithms)?'Upstream Civic Centers / Mini-park algorithms':stageInputs.some(stage=>stage.landscapeComposition)?'Upstream Civic Centers / Landscape Composition':stageInputs.some(stage=>stage.landscapeRooms)?'Upstream Civic Centers / Landscape Rooms':parkArchitecture?'Upstream Civic Centers / Large Park Architecture':activity ? 'Upstream Civic Centers / Activity Programming' : architectural ? 'Upstream Civic Centers / Rooms, Rails & Bays' : 'Upstream Civic Centers',
    experimentVersion: stageInputs.some(stage=>stage.landscapeComposition)?'landscape-composition-v1':stageInputs.some(stage=>stage.landscapeRooms)?'landscape-rooms-v1':parkArchitecture?'large-park-architecture-v1':activity ? 'rooms-rails-bays-activity-v1' : architectural ? 'rooms-rails-bays-v1' : 'focal-composition-v1',
    ...(parkArchitecture&&{plazaPlannerVersion:'rooms-rails-bays-activity-v1'}),
    sourceRevision: revision, sourceModified, seed: city.seed, world: { width: city.width, height: city.height },
    ...(activity && { amenityAllocation: model.geometry.plazaAmenityAllocation }),
    ...(architectural && { visualDiagnostics: { version: overlayVersion, styles: architecturalOverlayStyles,
      panel: '04 Rooms, shared paths, rails and bays', coordinateUnits: 'meters',
      scope: 'Live overlay primitives from all plazas visible in each page crop; the PDF clips these to the crop.',
      validation: architecturalSummary } }),
    effectiveEngineSettings: city.settings, stageInputs, robot: after.robot,
    coordinates: { units: 'meters', areaUnits: 'square meters', origin: [0, 0], x: 'right on map', y: 'down on map',
      orientation: 'bearingRadians measured clockwise from positive x in this map coordinate system',
      geometry: 'GeoJSON in local planar metric coordinates; rings include holes. Local context geometries marked clippedToContext are clipped to the crop rectangle.' },
    interpretation: { actual: 'Generated physical boundaries, surfaces, fixtures, doors, roads and crossings.',
      derived: 'Planner zones, axes, module envelopes, reservations and robot-center clearance are derived geometry, not physical obstacles. Robot clearance footprints are occupied-use footprints buffered by the configured final robot radius.',
      unavailable: ['No surveyed geographic coordinates or elevations.', ...(activity ? [] : ['No separate target count per furniture kind in ordinary plazas.']), 'No numerical per-fixture score exists for boolean placement checks.', 'Pre-candidate geometric filters are aggregated where no candidate record was constructed.'] } };
  const preSurfaces = surfaceIndexes(before.surfaces), postSurfaces = surfaceIndexes(after.surfaces);
  const buildings = recordIndex(after.buildings);
  const furniture = recordIndex(model.exportFurniture);
  const crossings = recordIndex(after.crossings);
  const roads = recordIndex(after.metricRoads?.configurations ?? [], 'centerline');
  const lanes = recordIndex(after.metricRoads?.lanes ?? []);
  const stalls = recordIndex(after.metricRoads?.stalls ?? []);
  const bridges = recordIndex(after.pedestrianBridges ?? []);
  const driveways = recordIndex(after.drivewayCrossings ?? []);
  const medianTrees = spatialIndex((after.medianTrees ?? []).map(center => ({ center, shape: point(center) })), item => item.shape);
  const gates = recordIndex((after.parkEntrances ?? []).filter(gate => gate.transition), 'transition');
  const crossingGates = recordIndex((after.parkEntrances ?? []).filter(gate => !gate.transition && gate.centerline?.length >= 2)
    .map(gate => ({ ...gate, geometry: write(line(gate.centerline)) })));
  const robotAreas = recordIndex(after.connectivity.robotComponents);
  const curbs = recordIndex(before.curbs.map(geometry => ({ geometry })));
  const markings = Object.fromEntries(Object.entries(after.metricRoads?.markings ?? {}).map(([key, geometry]) =>
    [key, spatialIndex(lines(read(geometry)).map(shape => ({ record: {}, shape })), item => item.shape)]));
  const radius = after.robot.requiredClearanceMeters / 2;
  const keepouts = recordIndex([
    ...model.buildingPlans.flatMap(building => building.doors.map((door, index) => ({
      kind: 'building-entrance', buildingId: building.id, entranceIndex: index,
      geometry: write(angularBuffer(line([door.threshold, offset(door.threshold, door.outward, 3.2)]), 0.85)),
    }))),
    ...model.crossingLinks.map(crossing => ({ kind: 'crossing', id: crossing.id, geometry: write(crossing.strip.buffer(1.1)) })),
    ...model.entrances.map((entrance, index) => ({ kind: 'park-entrance', index, geometry: write(entrance.transition.buffer(0.7)) })),
    ...model.parking.map(site => ({ kind: 'driveway', lotId: site.lotId, geometry: write(site.crossing.buffer(0.7)) })),
    ...model.bridges.map((bridge, index) => ({ kind: 'bridge', index, geometry: write(bridge.shape.buffer(0.6)) })),
    ...model.exportFurniture.filter(item => item.context !== 'plaza').flatMap(item => [
      { kind: 'street-fixture', fixtureId: item.id, geometry: item.occupiedGeometry ?? item.geometry },
      ...(item.bypassGeometry ? [{ kind: 'street-fixture-bypass', fixtureId: item.id, geometry: item.bypassGeometry }] : []),
      ...(item.curbLaneGeometry ? [{ kind: 'street-fixture-curb-lane', fixtureId: item.id, geometry: item.curbLaneGeometry }] : []),
    ]),
  ]);
  const overlayIndex = architectural && spatialIndex(after.plazaDesigns.flatMap(architecturalOverlayPrimitives).map(primitive => ({
    primitive,
    shape: primitive.geometry ? read(primitive.geometry) : point(primitive.at).buffer(architecturalOverlayStyles[primitive.style].radius ?? 4),
  })), item => item.shape);
  const designById = new Map(after.plazaDesigns.map(design => [design.plazaId, design]));
  const statsById = new Map(after.plazaFurnitureStats.map(stats => [stats.plazaId, stats]));
  const plazas = after.plazaCandidates.filter(record => record.use === 'plaza').map(record => {
    const shapeId = record.id;
    const shape = read(record.geometry), bounds = boundsFor(shape);
    const margin = Math.max(18, Math.min(35, Math.max(bounds.width, bounds.height) * 0.24));
    const crop = box(Math.max(0, bounds.minX - margin), Math.max(0, bounds.minY - margin),
      Math.min(city.width, bounds.maxX + margin), Math.min(city.height, bounds.maxY + margin));
    const design = designById.get(record.id), stats = statsById.get(record.id);
    const adjacentBuildings = nearby(buildings, crop).map(({ record, shape }) => ({
      ...record, walls: edges(shape.getBoundary()).map((wall, index) => ({ index, geometry: write(wall), length: wall.getLength() })),
    }));
    const localFurniture = nearby(furniture, crop).map(({ record, shape }) => ({
      ...record, belongsToPlaza: record.plazaId === shapeId,
      physicalFootprint: record.geometry,
      occupiedUseFootprint: record.occupiedGeometry ?? record.geometry,
      robotClearanceFootprint: write((record.occupiedGeometry ? read(record.occupiedGeometry) : shape).buffer(radius)),
    }));
    const localCrossings = cropped(crossings, crop);
    const localGates = cropped(gates, crop, 'transition');
    const protectedRegions = cropped(keepouts, crop);
    const visualDiagnostics = architectural ? nearby(overlayIndex, crop).map(item => item.primitive) : null;
    return { id: 'plaza-' + record.id, plazaId: record.id, boundary: record.geometry, area: shape.getArea(),
      perimeter: shape.getLength(), bounds, crop: boundsFor(crop), archetype: design?.archetype ?? null,
      robotAccessible: record.robotAccessible, waitingPoint: record.waitingPoint, streetSidewalk: record.streetSidewalk,
      region: record, adjacentBuildings, roads: cropped(roads, crop, 'centerline'), lanes: cropped(lanes, crop),
      parkingStalls: cropped(stalls, crop), curbs: cropped(curbs, crop).map(record => record.geometry),
      roadMarkings: Object.fromEntries(Object.entries(markings).map(([key, find]) => [key, cropped(find, crop).map(record => record.geometry)])),
      crossings: localCrossings, drivewayCrossings: cropped(driveways, crop), pedestrianBridges: cropped(bridges, crop),
      parkEntrances: [...localGates, ...cropped(crossingGates, crop)],
      medianTrees: nearby(medianTrees, crop).map(item => ({ center: item.center, displayCanopyDiameter: 3.3, displayTrunkDiameter: 0.4 })),
      beforeSurfaces: cropSurfaces(preSurfaces, crop), afterSurfaces: cropSurfaces(postSurfaces, crop),
      robotCenterComponents: cropped(robotAreas, crop), furniture: localFurniture,
      protectedRegions, design: design ?? null, statistics: stats ?? null,
      ...(architectural && { visualDiagnostics: { version: overlayVersion, primitives: visualDiagnostics } }) };
  });
  return { metadata, plazaCount: plazas.length, plazas };
}
