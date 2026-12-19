// SPDX-License-Identifier: LGPL-3.0-only
// Optional civic centers for the designed-plaza experiment.
import * as jsts from 'jsts';
import Vector from './vector';

const factory = new jsts.geom.GeometryFactory();
const coordinate = ({ x, y }) => new jsts.geom.Coordinate(x, y);
const vector = ({ x, y }) => new Vector(x, y);
const tau = Math.PI * 2;

function circle(center, radius) {
    return Array.from({ length: 49 }, (_, i) => {
        const angle = tau * (i % 48) / 48;
        return new Vector(center.x + radius * Math.cos(angle), center.y + radius * Math.sin(angle));
    });
}

function polygon(points) {
    const coords = points.map(coordinate);
    if (!coords[0].equals2D(coords.at(-1))) coords.push(coords[0]);
    return factory.createPolygon(factory.createLinearRing(coords), []).buffer(0);
}

function parts(shape, type) {
    if (shape.isEmpty()) return [];
    if (shape.getGeometryType() === type) return [shape];
    if (shape.getNumGeometries() === 1 && shape.getGeometryN(0) === shape) return [];
    return Array.from({ length: shape.getNumGeometries() }, (_, i) => parts(shape.getGeometryN(i), type)).flat();
}

function routeShape(route) {
    return factory.createLineString(route.map(coordinate));
}

function analyzeRing(center, radius, routes, obstacles, width, height) {
    if (center.x - radius - 9 < 0 || center.x + radius + 9 > width ||
        center.y - radius - 9 < 0 || center.y + radius + 9 > height) return null;
    const ring = circle(center, radius);
    const disk = polygon(ring);
    const vicinity = disk.buffer(9);
    if (obstacles.some(obstacle => obstacle.intersects(vicinity))) return null;
    const boundary = disk.getBoundary();
    const approaches = [];
    let nearbyLength = 0;
    const band = disk.buffer(6).difference(disk);
    for (const route of routes) {
        if (!route.getEnvelopeInternal().intersects(vicinity.getEnvelopeInternal())) continue;
        if (route.intersection(disk).getLength() > 0.5) {
            for (const hit of parts(route.intersection(boundary), 'Point')) {
                const at = vector(hit.getCoordinate());
                if (!approaches.some(other => other.distanceToSquared(at) < 0.01)) approaches.push(at);
            }
        }
        nearbyLength += route.intersection(band).getLength();
    }
    if (approaches.length < 3 || approaches.length > 12) return null;
    const bearings = approaches.map(at => Math.atan2(at.y - center.y, at.x - center.x)).sort((a, b) => a - b);
    const spacing = Math.min(...bearings.map((bearing, i) => ((bearings[i + 1] ?? bearings[0] + tau) - bearing) * radius));
    if (spacing < 9) return null;
    const score = Math.min(spacing, 22) - Math.abs(approaches.length - 6) * 1.5 -
        Math.max(0, nearbyLength - approaches.length * 8) * 0.32;
    return { radius, ring, disk, approaches, score };
}

export function planRadialCenters(bases, roads, exclusions, width, height) {
    const obstacles = [
        ...exclusions.filter(points => points.length >= 3).map(polygon),
        ...roads.slice(3).flat().filter(route => route.length >= 2).map(route => routeShape(route).buffer(6)),
    ];
    const centers = [];
    let groups = roads;
    for (const base of bases.filter(base => base.type === 'radial' && base.size >= 65)) {
        const center = vector(base.center);
        const preferred = Math.max(31, Math.min(53, base.size * 0.36));
        const shapes = groups.slice(0, 3).flat().filter(route => route.length >= 2).map(routeShape);
        const candidates = [0, -4, 4, -8, 8, -12, 12].map(delta => preferred + delta)
            .filter(radius => radius >= 30 && radius <= 60)
            .map(radius => analyzeRing(center, radius, shapes, obstacles, width, height))
            .filter(Boolean).sort((a, b) => b.score - a.score);
        if (!candidates.length) continue;
        const { radius, ring, disk, approaches } = candidates[0];
        const parkRadius = radius - 16;
        const park = circle(center, parkRadius);
        const cut = (route) => {
            const shape = routeShape(route);
            if (!shape.getEnvelopeInternal().intersects(disk.getEnvelopeInternal()) || !shape.intersects(disk)) return [route];
            return parts(shape.difference(disk), 'LineString').filter(part => part.getLength() > 1)
                .map(part => part.getCoordinates().map(vector));
        };
        groups = groups.map((group, i) => i < 3 ? group.flatMap(cut) : group);
        groups[2] = [...groups[2], ring];
        // Two clear park axes follow the radial district's approach bearing.
        const first = approaches[0];
        const angle = Math.atan2(first.y - center.y, first.x - center.x);
        const paths = [angle, angle + Math.PI / 2].map(bearing => [-1, 1].map(sign =>
            new Vector(center.x + sign * (parkRadius + 4) * Math.cos(bearing),
                center.y + sign * (parkRadius + 4) * Math.sin(bearing))));
        centers.push({ center, radius, parkRadius, outer: ring, park, paths, approaches });
        obstacles.push(disk);
    }
    return { groups, centers };
}

export function excludeRadialBuildings(lots, centers) {
    if (!centers.length) return lots;
    const masks = centers.map(center => polygon(center.outer));
    return lots.filter(lot => lot.every(footprint => {
        const shape = polygon(footprint);
        return masks.every(mask => !mask.getEnvelopeInternal().intersects(shape.getEnvelopeInternal()) ||
            mask.intersection(shape).getArea() <= 0.001);
    }));
}
