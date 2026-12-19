// SPDX-License-Identifier: LGPL-3.0-only
// Optional civic roundabouts for the designed-plaza experiment.
import * as jsts from 'jsts';
import Vector from './vector';
import { precisionOverlay } from './blocks';

const factory = new jsts.geom.GeometryFactory();
const coordinate = ({ x, y }) => new jsts.geom.Coordinate(x, y);
const vector = ({ x, y }) => new Vector(x, y);
const tau = Math.PI * 2;
const transitionWidth = 14;
const normAngle = angle => (angle + tau) % tau;
const angleAt = (center, at) => normAngle(Math.atan2(at.y - center.y, at.x - center.x));
const angleGap = (a, b) => Math.abs(((a - b + 3 * Math.PI) % tau) - Math.PI);
const signedGap = (a, b) => ((a - b + 3 * Math.PI) % tau) - Math.PI;
const atAngle = (center, radius, angle) => new Vector(center.x + radius * Math.cos(angle), center.y + radius * Math.sin(angle));

function circle(center, radius, entries = []) {
    const bearings = Array.from({ length: 64 }, (_, i) => (i + 0.37) * tau / 64);
    const seam = bearings.find(angle => entries.every(entry => angleGap(entry, angle) > 0.015)) ?? bearings[0];
    const angles = [...bearings.filter(angle => entries.every(entry => angleGap(entry, angle) > 0.0001)), ...entries]
        .sort((a, b) => normAngle(a - seam) - normAngle(b - seam));
    const points = angles.map(angle => atAngle(center, radius, angle));
    return [...points, points[0].clone()];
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

function protectedGround(exclusions, protectedRoads) {
    return [...exclusions.filter(points => points.length >= 3).map(polygon),
        ...protectedRoads.filter(route => route.length >= 2).map(route => routeShape(route).buffer(6))];
}

// Plan sites before integrating primary roads, while the radial fields can still be moved.
// A field that cannot fit a dry roundabout is omitted instead of producing a raw radial hub.
export function reserveRadialCenters(bases, exclusions, protectedRoads, width, height, relocate = true) {
    const obstacles = protectedGround(exclusions, protectedRoads);
    const plans = [];
    bases.forEach((base, baseIndex) => {
        if (base.type !== 'radial') return;
        const original = vector(base.center);
        const preferred = Math.max(32, Math.min(58, base.size * 0.44));
        const radii = [...new Set([preferred, preferred - 5, preferred - 10, preferred - 15, 27]
            .filter(radius => radius >= 27))];
        const fits = (center, radius) => {
            const margin = radius + transitionWidth + 7;
            if (center.x - margin < 0 || center.y - margin < 0 || center.x + margin > width || center.y + margin > height) return false;
            const probe = factory.createPoint(coordinate(center));
            return obstacles.every(shape => !shape.isWithinDistance(probe, margin));
        };
        let best = radii.map(radius => ({ center: original, radius, cost: (preferred - radius) * 1.5 })).find(plan => fits(plan.center, plan.radius));
        if (relocate && !best) {
            const grid = [];
            for (let x = 48; x < width - 47; x += 14) {
                for (let y = 48; y < height - 47; y += 14) {
                    const center = new Vector(x, y);
                    grid.push({ center, cost: Math.sqrt(center.distanceToSquared(original)) });
                }
            }
            grid.sort((a, b) => a.cost - b.cost);
            for (const { center, cost } of grid) {
                if (best && cost >= best.cost) break;
                const radius = radii.find(radius => fits(center, radius));
                if (radius === undefined) continue;
                const score = cost + (preferred - radius) * 1.5;
                if (!best || score < best.cost) best = { center, radius, cost: score };
            }
        }
        if (!best) return;
        const plan = { baseIndex, center: best.center, radius: best.radius, transitionRadius: best.radius + transitionWidth,
            fieldSize: base.size };
        plans.push(plan);
        obstacles.push(polygon(circle(plan.center, plan.transitionRadius)));
    });
    return plans;
}

export function excludeRoundaboutParks(parks, plans) {
    if (!plans.length) return parks;
    const reserves = plans.map(plan => polygon(circle(plan.center, plan.transitionRadius + 5)));
    return parks.filter(park => {
        const shape = polygon(park);
        return reserves.every(reserve => !reserve.intersects(shape));
    });
}

function clipRoads(groups, plan) {
    const disk = polygon(circle(plan.center, plan.transitionRadius));
    const boundary = disk.getBoundary();
    const entries = [];
    const outside = groups.map((group, kind) => kind > 2 ? group : group.flatMap(route => {
        const shape = routeShape(route);
        if (!shape.getEnvelopeInternal().intersects(disk.getEnvelopeInternal()) || !shape.intersects(disk)) return [route];
        return parts(precisionOverlay((a, b) => a.difference(b), shape, disk), 'LineString').flatMap(part => {
            const piece = part.getCoordinates().map(vector);
            const ends = [0, piece.length - 1].filter(index =>
                boundary.distance(factory.createPoint(coordinate(piece[index]))) < 0.15);
            if (part.getLength() < 1 || (ends.length === 2 && part.getLength() < 5)) return [];
            for (const index of ends) {
                const at = piece[index];
                const adjacent = piece[index === 0 ? 1 : index - 1];
                const direction = adjacent.clone().sub(at).normalize();
                const radial = at.clone().sub(plan.center).normalize();
                entries.push({ at, piece, start: index === 0, kind, angle: angleAt(plan.center, at),
                    priority: (3 - kind) * 3 + Math.abs(direction.dot(radial)) * 2 });
            }
            return [piece];
        });
    }));
    return { groups: outside, entries };
}

function clusterApproaches(entries, radius) {
    const selected = [];
    const minimumAngle = Math.max(20 / radius, tau / 8);
    for (const entry of [...entries].sort((a, b) => b.priority - a.priority || a.angle - b.angle)) {
        if (selected.every(cluster => angleGap(cluster.entry.angle, entry.angle) >= minimumAngle)) {
            selected.push({ entry, members: [] });
        }
    }
    for (const entry of entries) {
        const cluster = selected.reduce((best, next) => angleGap(entry.angle, next.entry.angle) < angleGap(entry.angle, best.entry.angle) ? next : best, selected[0]);
        cluster?.members.push(entry);
    }
    return selected.sort((a, b) => a.entry.angle - b.entry.angle);
}

function snapEntry(entry, at) {
    if (entry.start) entry.piece[0] = at;
    else entry.piece[entry.piece.length - 1] = at;
}

// Close approaches from the old tensor graph join a short, consistent collector
// outside the circulatory roadway. Only its representative connects to the ring.
function connectCluster(cluster, center, transitionRadius, groups) {
    const { entry, members } = cluster;
    const nodes = [entry];
    for (const member of [...members].sort((a, b) => b.priority - a.priority)) {
        if (member === entry) continue;
        const near = nodes.find(node => node.at.distanceToSquared(member.at) < 6 ** 2);
        if (near) snapEntry(member, near.at);
        else nodes.push(member);
    }
    nodes.sort((a, b) => signedGap(a.angle, entry.angle) - signedGap(b.angle, entry.angle));
    if (nodes.length > 1) {
        const collector = [nodes[0].at];
        for (let i = 1; i < nodes.length; i++) {
            const from = nodes[i - 1], to = nodes[i];
            const gap = signedGap(to.angle, from.angle);
            const steps = Math.max(1, Math.ceil(Math.abs(gap) * transitionRadius / 3));
            for (let j = 1; j < steps; j++) collector.push(atAngle(center, transitionRadius, from.angle + gap * j / steps));
            collector.push(to.at);
        }
        groups[2].push(collector);
    }
}

function addFallbackApproaches(clusters, groups, plan, obstacles) {
    if (clusters.length >= 2) return;
    const probe = factory.createPoint(coordinate(plan.center));
    const candidates = groups.slice(0, 3).flat().map(route => {
        const shape = routeShape(route);
        const near = jsts.operation.distance.DistanceOp.nearestPoints(probe, shape)[1];
        const at = vector(near), angle = angleAt(plan.center, at);
        return { at, angle, distance: at.distanceToSquared(plan.center) };
    }).sort((a, b) => a.distance - b.distance);
    for (const candidate of candidates) {
        if (clusters.length >= 2) break;
        if (candidate.distance > (plan.transitionRadius + 100) ** 2 ||
            clusters.some(cluster => angleGap(cluster.entry.angle, candidate.angle) < Math.PI / 3)) continue;
        const ringPoint = atAngle(plan.center, plan.radius, candidate.angle);
        const connector = routeShape([ringPoint, candidate.at]);
        if (obstacles.some(obstacle => obstacle.intersects(connector))) continue;
        const piece = [candidate.at];
        const entry = { ...candidate, start: true, piece, priority: 0, kind: 2 };
        clusters.push({ entry, members: [entry] });
        groups[2].push(piece);
    }
}

export function planRadialCenters(bases, roads, exclusions, width, height, reserved = null) {
    const obstacles = protectedGround(exclusions, roads.slice(3).flat());
    const plans = reserved ?? reserveRadialCenters(bases, exclusions, roads.slice(3).flat(), width, height, false);
    const centers = [];
    let groups = roads;
    for (const plan of plans) {
        const { center, radius, transitionRadius, fieldSize } = plan;
        const clipped = clipRoads(groups, plan);
        groups = clipped.groups;
        const clusters = clusterApproaches(clipped.entries, radius);
        addFallbackApproaches(clusters, groups, plan, obstacles);
        const bearings = clusters.map(cluster => cluster.entry.angle);
        const ring = circle(center, radius, bearings);
        for (const cluster of clusters) {
            connectCluster(cluster, center, transitionRadius, groups);
            const { entry } = cluster;
            const target = atAngle(center, radius, entry.angle);
            if (entry.start) entry.piece.unshift(target);
            else entry.piece.push(target);
        }
        groups = groups.map(group => group.map(route => route.filter((at, i) => !i || at.distanceToSquared(route[i - 1]) > 1e-8))
            .filter(route => route.length >= 2));
        groups[2] = [...groups[2], ring];
        const parkRadius = radius - 16;
        const park = circle(center, parkRadius);
        const angle = bearings[0] ?? 0;
        const paths = [angle, angle + Math.PI / 2].map(bearing => [-1, 1].map(sign =>
            atAngle(center, sign * (parkRadius + 4), bearing)));
        centers.push({ center, radius, transitionRadius, fieldSize, parkRadius, outer: ring, park, paths,
            approaches: bearings.map(bearing => atAngle(center, radius, bearing)), roundabout: true });
        obstacles.push(polygon(circle(center, transitionRadius)));
    }
    return { groups, centers };
}

export function excludeRadialBuildings(lots, centers) {
    if (!centers.length) return lots;
    const masks = centers.map(center => polygon(center.outer));
    return lots.filter(lot => lot.every(footprint => {
        const shape = polygon(footprint);
        return masks.every(mask => !mask.getEnvelopeInternal().intersects(shape.getEnvelopeInternal()) ||
            precisionOverlay((a, b) => a.intersection(b), mask, shape).getArea() <= 0.001);
    }));
}
