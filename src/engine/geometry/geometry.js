
import * as jstsModule from 'jsts';
import clipping from 'polygon-clipping';

// The JSTS UMD distribution marks its named exports as ES module exports.
const jsts = jstsModule.default ?? jstsModule;
const reader = new jsts.io.GeoJSONReader();
const writer = new jsts.io.GeoJSONWriter();
const factory = new jsts.geom.GeometryFactory();
const { UnaryUnionOp } = jsts.operation.union;
const millimeter = new jsts.geom.PrecisionModel(1000);
function reduce(geometry) {
  try {
    return jsts.precision.GeometryPrecisionReducer.reduce(geometry, millimeter);
  } catch (error) {
    if (!areaShape(geometry)) throw error;
    // JSTS's precision reducer can fail while validating nearly collapsed interior rings.
    // Normalize the rounded rings through the polygon overlay engine at the same 1 mm precision.
    const raw = write(geometry);
    const polygons = raw.type === 'Polygon' ? [raw.coordinates] : raw.coordinates;
    const rounded = polygons.map(rings => rings.map(ring =>
      ring.map(at => at.map(value => Math.round(value * 1000) / 1000))));
    const normalized = clipping.union(rounded);
    if (!normalized.length) return empty;
    return reader.read(normalized.length === 1
      ? { type: 'Polygon', coordinates: normalized[0] }
      : { type: 'MultiPolygon', coordinates: normalized });
  }
}
const isCollection = shape => shape.getGeometryType() === 'GeometryCollection';
const members = shape => Array.from({ length: shape.getNumGeometries() }, (_, i) => shape.getGeometryN(i));
const areaShape = shape => ['Polygon', 'MultiPolygon'].includes(shape.getGeometryType());
const coordinates = new WeakMap();
export const empty = factory.createPolygon();
export const seam = 0.015;
export const areaTolerance = 0.0001;
export const overlayGuard = 0.002;

function closeRing(points) {
  if (!points.length) return points;
  const first = points[0], last = points.at(-1);
  return first[0] === last[0] && first[1] === last[1] ? points : [...points, first];
}

export function polygon(points, holes = []) {
  if (new Set(points.map(point => point.join())).size < 3) return empty;
  return reader.read({ type: 'Polygon', coordinates: [closeRing(points), ...holes.map(closeRing)] });
}

// Buffer a ring as signed polygon offsets. Flat-capped LineString buffers
// in the bundled JSTS leave a wedge at a coincident pair of terminal points.
export function surfaceBand(shape,left,right) {
  const points=cleanPoints(shape.getCoordinates());
  if(shape.isClosed() && points.length>=4){
    const ring=polygon(points);
    if(ring.isValid()&&!ring.isEmpty()){
      const ccw=points.slice(1).reduce((sum,b,i)=>sum+points[i][0]*b[1]-points[i][1]*b[0],0)>0;
      const outward=ccw?-1:1;
      const signed=d=>d===0?ring:ring.buffer(outward*d,12);
      return subtract(signed(ccw?left:right),signed(ccw?right:left));
    }
    // A self-crossing loop has no consistent polygon interior. Extend the
    // trace past both ends so its original seam is an ordinary interior join.
    shape=line([points.at(-2),...points,points[1]]);
  }
  if(Math.abs(left+right)<1e-8)return streetBuffer(shape,right);
  // A continuous round-join, butt-ended sweep avoids the single-sided
  // BufferOp failures on almost coincident short bends in the bundled JSTS.
  return streetBuffer(offsetLine(shape,(left+right)/2),(right-left)/2);
}

export const streetBuffer = (shape, radius) => shape.buffer(radius, 8, jsts.operation.buffer.BufferParameters.CAP_FLAT);

const angularParams = new jsts.operation.buffer.BufferParameters();
angularParams.setEndCapStyle(jsts.operation.buffer.BufferParameters.CAP_SQUARE);
angularParams.setJoinStyle(jsts.operation.buffer.BufferParameters.JOIN_MITRE);
angularParams.setMitreLimit(3);
export const angularBuffer = (shape, distance) =>
  jsts.operation.buffer.BufferOp.bufferOp(shape, distance, angularParams);

export function line(points) {
  return reader.read({ type: 'LineString', coordinates: points });
}

export function offsetLine(shape, distance) {
  const points = cleanPoints(shape.getCoordinates());
  const normals = points.slice(1).map(([x, y], i) => {
    const dx = x - points[i][0], dy = y - points[i][1];
    const length = Math.hypot(dx, dy);
    return [-dy / length, dx / length];
  });
  const closed = points.length > 2 && points[0][0] === points.at(-1)[0] && points[0][1] === points.at(-1)[1];
  return points.length < 2 ? factory.createLineString() : line(points.map(([x, y], i) => {
    const before = closed && i === 0 ? normals.at(-1) : normals[Math.max(0, i - 1)];
    const after = closed && i === normals.length ? normals[0] : normals[Math.min(normals.length - 1, i)];
    const divisor = 1 + before[0] * after[0] + before[1] * after[1];
    const miter = divisor >= 0.5 ? [(before[0] + after[0]) / divisor, (before[1] + after[1]) / divisor] : after;
    return [x + miter[0] * distance, y + miter[1] * distance];
  }));
}

export function point([x, y]) {
  return factory.createPoint(new jsts.geom.Coordinate(x, y));
}

export const xy = ({ x, y }) => [x, y];
export const write = geometry => writer.write(geometry);
export const readGeometry = geometry => reader.read(geometry);

function parts(geometry, type) {
  if (!geometry || geometry.isEmpty()) return [];
  const actual = geometry.getGeometryType();
  if (actual === type || (type === 'LineString' && actual === 'LinearRing')) return [geometry];
  if (geometry.getNumGeometries() === 1 && geometry.getGeometryN(0) === geometry) return [];
  return Array.from({ length: geometry.getNumGeometries() }, (_, i) =>
    parts(geometry.getGeometryN(i), type)).flat();
}

export const polygons = geometry => parts(geometry, 'Polygon');
export const lines = geometry => parts(geometry, 'LineString');

export function edges(geometry) {
  return lines(geometry).flatMap(shape => {
    const coords = shape.getCoordinates().map(xy);
    return coords.slice(1).map((at, i) => line([coords[i], at]));
  });
}

export function union(geometries) {
  const present = geometries.filter(geometry => !geometry.isEmpty());
  if (present.length <= 1) return present[0] ?? empty;
  if (present.every(areaShape)) return clip('union', present);
  return withPrecision((...shapes) => UnaryUnionOp.union(factory.createGeometryCollection(shapes)), present);
}

function clip(operation, shapes) {
  const run = inputs => {
    const result = clipping[operation](...inputs.map(shape => {
      if (!coordinates.has(shape)) coordinates.set(shape, write(shape).coordinates);
      return coordinates.get(shape);
    }));
    if (!result.length) return empty;
    return result.length === 1
      ? reader.read({ type: 'Polygon', coordinates: result[0] })
      : reader.read({ type: 'MultiPolygon', coordinates: result });
  };
  try {
    return run(shapes);
  } catch (error) {
    // Very close vertices can defeat either floating-point overlay implementation.
    const reduced = shapes.map(reduce).filter(shape => !shape.isEmpty());
    if (reduced.length !== shapes.length && operation !== 'union') {
      if (operation === 'intersection' || reduce(shapes[0]).isEmpty()) return empty;
    }
    if (!reduced.length) return empty;
    try {
      return run(reduced);
    } catch (retryError) {
      if (operation !== 'union') throw retryError;
      // A large batch of nearly coincident crossings can still defeat the
      // sweep line after rounding. JSTS uses a spatially cascaded polygon union.
      return UnaryUnionOp.union(factory.createGeometryCollection(reduced));
    }
  }
}

function withPrecision(operation, shapes) {
  try {
    return operation(...shapes);
  } catch (error) {
    if (error.name !== 'TopologyException') throw error;
    return operation(...shapes.map(reduce));
  }
}

export function polygonal(geometry) {
  const members = polygons(geometry);
  return members.length > 1 ? factory.createMultiPolygon(members) : members[0] ?? empty;
}

export function cleanArea(geometry) {
  const members = polygons(geometry).flatMap(shape => shape.isValid() ? [shape] : polygons(shape.buffer(0)))
    .filter(shape => shape.getArea() > areaTolerance);
  if (!members.length) return empty;
  const area = members.length > 1 ? factory.createMultiPolygon(members) : members[0];
  return area.isValid() ? area : polygonal(area.buffer(0));
}

export function intersection(a, b) {
  if (!a.getEnvelopeInternal().intersects(b.getEnvelopeInternal())) return empty;
  if (isCollection(a)) return union(members(a).map(member => intersection(member, b)));
  if (isCollection(b)) return union(members(b).map(member => intersection(a, member)));
  return areaShape(a) && areaShape(b)
    ? clip('intersection', [a, b]) : withPrecision((a, b) => a.intersection(b), [a, b]);
}

export function subtract(a, b) {
  if (!a.getEnvelopeInternal().intersects(b.getEnvelopeInternal())) return a;
  if (isCollection(a)) return union(members(a).map(member => subtract(member, b)));
  if (isCollection(b)) return members(b).reduce((remaining, member) => subtract(remaining, member), a);
  return areaShape(a) && areaShape(b)
    ? clip('difference', [a, b]) : withPrecision((a, b) => a.difference(b), [a, b]);
}

export function spatialIndex(geometries, shape = value => value) {
  const index = new jsts.index.strtree.STRtree();
  geometries.forEach((value, order) => index.insert(shape(value).getEnvelopeInternal(), { value, order }));
  return (query, padding = 0) => {
    const envelope = new jsts.geom.Envelope(query.getEnvelopeInternal());
    envelope.expandBy(padding);
    return index.query(envelope).toArray().sort((a, b) => a.order - b.order).map(item => item.value);
  };
}

export function nearPoint(a, b) {
  const [from, to] = jsts.operation.distance.DistanceOp.nearestPoints(a, b);
  return [xy(from), xy(to)];
}

export function containsPoint(shape) {
  const locator = new jsts.algorithm.locate.IndexedPointInAreaLocator(shape);
  return at => locator.locate(at.getCoordinate()) !== jsts.geom.Location.EXTERIOR;
}

// Overlapping tiles retain a complete 12 m neighborhood around each query point.
export function localPolygons(geometry, halo = 12) {
  const findWorld = spatialIndex(polygons(geometry));
  const tiles = new Map();
  const districts = new Map();
  const tileSize = 36;
  const tilesPerDistrict = 5;
  function clipTile(i, j, size, find) {
    const left = i * size - halo, top = j * size - halo;
    const right = left + size + 2 * halo, bottom = top + size + 2 * halo;
    const tile = polygon([[left, top], [right, top], [right, bottom], [left, bottom]]);
    return find(tile).flatMap(shape => polygons(intersection(shape, tile)));
  }
  return ([x, y]) => {
    const i = Math.floor(x / tileSize), j = Math.floor(y / tileSize);
    const key = [i, j].join();
    if (!tiles.has(key)) {
      const u = Math.floor(i / tilesPerDistrict), v = Math.floor(j / tilesPerDistrict);
      const district = [u, v].join();
      if (!districts.has(district)) {
        const shapes = clipTile(u, v, tileSize * tilesPerDistrict, findWorld);
        districts.set(district, spatialIndex(shapes));
      }
      tiles.set(key, clipTile(i, j, tileSize, districts.get(district)));
    }
    return tiles.get(key);
  };
}

export function segmentIntersection(a, b) {
  const intersector = new jsts.algorithm.RobustLineIntersector();
  intersector.computeIntersection(...a.shape.getCoordinates(), ...b.shape.getCoordinates());
  if (intersector.getIntersectionNum() === 1) return xy(intersector.getIntersection(0));
}

export function cleanPoints(input) {
  const points = [];
  for (const raw of input) {
    const p = xy(raw);
    const last = points.at(-1);
    if (!last || last[0] !== p[0] || last[1] !== p[1]) points.push(p);
  }
  return points;
}
