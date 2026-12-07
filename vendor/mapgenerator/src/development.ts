// SPDX-License-Identifier: LGPL-3.0-only
import * as jsts from 'jsts';
import PolygonUtil from './impl/polygon_util';
import { random } from './random';
import Vector from './vector';

const factory = new jsts.geom.GeometryFactory();
const coordinate = (point: Vector) => new jsts.geom.Coordinate(point.x, point.y);
const precision = new jsts.geom.PrecisionModel(1000);
const minimumFootprintArea = 18;
const minimumSetback = 3.25; // Clears the 5 m road and its visible casing.

function polygons(shape): any[] {
    if (shape.isEmpty()) return [];
    if (shape.getGeometryType() === 'Polygon') return [shape];
    if (shape.getGeometryType() !== 'MultiPolygon' && shape.getGeometryType() !== 'GeometryCollection') return [];
    return Array.from({ length: shape.getNumGeometries() }, (_, i) => polygons(shape.getGeometryN(i))).flat();
}

function ring(points: Vector[]) {
    const vertices = points.map(coordinate);
    if (!vertices[0].equals2D(vertices[vertices.length - 1])) vertices.push(vertices[0]);
    return factory.createPolygon(factory.createLinearRing(vertices), []);
}

function rings(polygon) {
    const vertices = line => line.getCoordinates().map(({ x, y }) => new Vector(x, y));
    return {
        shell: vertices(polygon.getExteriorRing()),
        holes: Array.from({ length: polygon.getNumInteriorRing() }, (_, i) => vertices(polygon.getInteriorRingN(i))),
    };
}

function overlay(operation, ...shapes) {
    try {
        return operation(...shapes);
    } catch (error) {
        if (error.name !== 'TopologyException') throw error;
        return operation(...shapes.map(shape => jsts.precision.GeometryPrecisionReducer.reduce(shape, precision)));
    }
}

export function developBlocks(roads: Vector[][], excluded: Vector[][], config) {
    const lines = roads.filter(points => points.length >= 2).map(points => factory.createLineString(points.map(coordinate)));
    const linework = factory.createMultiLineString(lines);
    const noded = overlay(shape => jsts.operation.union.UnaryUnionOp.union(shape), linework);
    const polygonizer = new (jsts.operation as any).polygonize.Polygonizer();
    if (noded && !noded.isEmpty()) polygonizer.add(noded);
    const faces = polygonizer.getPolygons();
    const masks = excluded.filter(points => new Set(points.map(({ x, y }) => x + ',' + y)).size >= 3)
        .map(points => ring(points).buffer(0));
    const mask = masks.length ? overlay(shape => jsts.operation.union.UnaryUnionOp.union(shape),
        factory.createGeometryCollection(masks)) : factory.createPolygon();
    const blocks = [];
    const buildings = [];
    const development = { blocks: 0, occupied: 0, singleBuilding: 0, subdivided: 0,
        vacant: 0, constrained: 0 };

    for (const face of faces.toArray()) {
        const land = mask.isEmpty() || !face.getEnvelopeInternal().intersects(mask.getEnvelopeInternal()) ? face
            : overlay((shape, exclusion) => shape.difference(exclusion), face, mask);
        for (const block of polygons(land)) {
            if (block.getArea() < minimumFootprintArea) continue;
            development.blocks++;
            blocks.push(rings(block));
            let buildable = polygons(block.buffer(-Math.max(config.shrinkSpacing, minimumSetback)));
            // At sharp corners a smaller setback can preserve a usable footprint.
            if (!buildable.some(shape => shape.getArea() >= minimumFootprintArea) && config.shrinkSpacing > minimumSetback) {
                buildable = polygons(block.buffer(-minimumSetback));
            }
            const sites = buildable.filter(shape => shape.getArea() >= minimumFootprintArea);
            if (!sites.length) {
                development.constrained++;
                continue;
            }
            // Keep intentional vacancies limited to modest sites.
            const area = sites.reduce((total, site) => total + site.getArea(), 0);
            if (area < 300 && random() < config.vacantLots) {
                development.vacant++;
                continue;
            }
            development.occupied++;
            const keepWhole = random() < config.chanceNoDivide;
            const footprints = sites.flatMap(site => {
                const outline = rings(site);
                if (keepWhole || outline.holes.length) return [outline];
                return PolygonUtil.subdividePolygon(outline.shell, config.minArea)
                    .map(shell => ({ shell, holes: [] }));
            });
            development[footprints.length === 1 ? 'singleBuilding' : 'subdivided']++;
            buildings.push(...footprints);
        }
    }
    return { blocks, buildings, development };
}
