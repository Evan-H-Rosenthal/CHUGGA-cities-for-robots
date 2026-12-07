// SPDX-License-Identifier: LGPL-3.0-only
import * as jsts from 'jsts';
import { overlay, polygons, ring, rings } from './blocks';
import Vector from './vector';

const factory = new jsts.geom.GeometryFactory();
const roadWidths = { minor: 2, major: 4, riverbank: 4, main: 5, coastal: 5 };
const shoulder = 0.7; // Includes the visible road casing.
const minimumFootprintArea = 6;

function index(entries, geometry = entry => entry) {
    const tree = new jsts.index.strtree.STRtree();
    for (const entry of entries) {
        const shape = geometry(entry);
        if (!shape.isEmpty()) tree.insert(shape.getEnvelopeInternal(), entry);
    }
    return shape => tree.query(shape.getEnvelopeInternal()).toArray();
}

function validShapes(outline: Vector[]) {
    if (new Set(outline.map(({ x, y }) => x + ',' + y)).size < 3) return [];
    const shape = ring(outline);
    return polygons(shape.isValid() ? shape : shape.buffer(0));
}

export function completeBuildingLots(legacy: Vector[][][], blocks, roads, setback: number) {
    const inherited = index(legacy.flat().flatMap(validShapes).map(shape => ({ shape })), entry => entry.shape);
    let nearbyRoads;
    const additions = [];
    let unbuildable = 0;

    for (const block of blocks) {
        const existing = inherited(block);
        if (existing.some(entry => {
            entry.interior ??= entry.shape.getInteriorPoint();
            return block.covers(entry.interior) ||
                overlay((site, building) => site.intersection(building), block, entry.shape).getArea() > 1;
        })) continue;

        nearbyRoads ??= index(Object.entries(roadWidths).flatMap(([kind, width]) =>
            roads[kind].filter(route => route.length >= 2).map(route => {
                const line = factory.createLineString(route.map(({ x, y }) => new jsts.geom.Coordinate(x, y)));
                return line.buffer(width / 2 + shoulder);
            })));
        const exclusions = nearbyRoads(block).concat(existing.map(entry => entry.shape));
        let available = block;
        if (exclusions.length) {
            const mask = overlay(shapes => jsts.operation.union.UnaryUnionOp.union(shapes),
                factory.createGeometryCollection(exclusions));
            available = overlay((site, obstacles) => site.difference(obstacles), block, mask);
        }

        // Try the normal setback first. A narrow lot may only have room behind the road casing.
        const largest = geometry => polygons(geometry)
            .filter(shape => shape.getArea() >= minimumFootprintArea)
            .sort((a, b) => b.getArea() - a.getArea())[0];
        const preferred = setback > 0
            ? largest(overlay((site, inset) => site.intersection(inset), available, block.buffer(-setback)))
            : largest(available);
        const footprint = preferred ?? largest(available.buffer(-0.4)) ?? largest(available);
        if (footprint) additions.push([rings(footprint)]);
        else unbuildable++;
    }

    return {
        lots: legacy.map(lot => lot.map(shell => ({ shell, holes: [] }))).concat(additions),
        infilled: additions.length,
        unbuildable,
    };
}
