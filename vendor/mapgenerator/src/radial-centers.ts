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
export function reserveRadialCenters(bases, exclusions, protectedRoads, width, height, relocate = true, repairSmallRings = false) {
    const obstacles = protectedGround(exclusions, protectedRoads);
    const plans = [];
    bases.forEach((base, baseIndex) => {
        if (base.type !== 'radial') return;
        const original = vector(base.center);
        const minimumRadius = repairSmallRings ? 22 : 27;
        const preferred = Math.max(repairSmallRings ? 22 : 32, Math.min(58, base.size * 0.44));
        const radii = [...new Set([preferred, preferred - 5, preferred - 10, preferred - 15, 27, minimumRadius]
            .filter(radius => radius >= minimumRadius && radius <= preferred))].sort((a, b) => b - a);
        const transition = radius => repairSmallRings ? Math.min(transitionWidth, Math.max(8, radius * 0.32)) : transitionWidth;
        const fits = (center, radius) => {
            const margin = radius + transition(radius) + 7;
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
        const plan = { baseIndex, center: best.center, radius: best.radius, transitionRadius: best.radius + transition(best.radius),
            fieldSize: base.size };
        plans.push(plan);
        obstacles.push(polygon(circle(plan.center, plan.transitionRadius)));
    });
    return plans;
}

// Circumcenters recover rings even when the upstream graph split them across
// several differently classified streamlines. Angular support must come from the
// actual road segments, rather than the tensor field's theoretical geometry.
function circumcircle(a, b, c) {
    const u = b.clone().sub(a), v = c.clone().sub(a);
    const determinant = 2 * (u.x * v.y - u.y * v.x);
    if (Math.abs(determinant) < 0.01) return null;
    const uu = u.x * u.x + u.y * u.y, vv = v.x * v.x + v.y * v.y;
    const center = new Vector(a.x + (uu * v.y - vv * u.y) / determinant,
        a.y + (u.x * vv - v.x * uu) / determinant);
    const radius = Math.sqrt(center.distanceToSquared(a));
    return { center, radius };
}

function circularSupport(candidate, segments) {
    const bins = 48;
    const coverage = new Set();
    const { center, radius } = candidate;
    const tolerance = Math.max(0.6, radius * 0.055);
    for (const [a, b] of segments) {
        if (Math.abs(Math.sqrt(a.distanceToSquared(center)) - radius) > tolerance ||
            Math.abs(Math.sqrt(b.distanceToSquared(center)) - radius) > tolerance) continue;
        const start = angleAt(center, a), gap = signedGap(angleAt(center, b), start);
        // Very long chords are not evidence of an arc.
        if (Math.abs(gap) > Math.PI / 3) continue;
        const count = Math.max(1, Math.ceil(Math.abs(gap) / tau * bins * 2));
        for (let i = 0; i <= count; i++) coverage.add(Math.floor(normAngle(start + gap * i / count) / tau * bins) % bins);
    }
    return coverage.size;
}

export function findCircularRings(bases, roads) {
    const radials = bases.filter(base => base.type === 'radial');
    if (!radials.length) return [];
    const routes = roads.slice(0, 3).flat().filter(route => route.length >= 2);
    const segments = routes.flatMap(route => route.slice(1).map((at, i) => [route[i], at]));
    const candidates = [];
    const add = candidate => {
        if (!candidate || candidate.radius < 1 || !Number.isFinite(candidate.radius)) return;
        if (!radials.some(base => candidate.center.distanceToSquared(vector(base.center)) <= (base.size * 0.72) ** 2 &&
            candidate.radius <= base.size * 1.1)) return;
        if (candidates.some(previous => previous.center.distanceToSquared(candidate.center) < Math.max(1, candidate.radius * 0.045) ** 2 &&
            Math.abs(previous.radius - candidate.radius) < Math.max(0.8, candidate.radius * 0.045))) return;
        candidates.push(candidate);
    };
    for (const route of routes) {
        for (let i = 1; i + 1 < route.length; i++) add(circumcircle(route[i - 1], route[i], route[i + 1]));
    }
    // Include fragmented arcs with too few samples to fit a circumcircle.
    for (const base of radials) {
        const center = vector(base.center);
        for (const [a, b] of segments) {
            const radius = Math.sqrt(a.distanceToSquared(center));
            if (Math.abs(radius - Math.sqrt(b.distanceToSquared(center))) <= Math.max(0.5, radius * 0.035)) add({ center, radius });
        }
    }
    const observed = candidates.map(candidate => ({ ...candidate, support: circularSupport(candidate, segments) }))
        .filter(candidate => candidate.support >= 44)
        .sort((a, b) => b.support - a.support || a.radius - b.radius);
    const rings = [];
    for (const candidate of observed) {
        if (rings.some(ring => ring.center.distanceToSquared(candidate.center) < Math.max(3, candidate.radius * 0.09) ** 2 &&
            Math.abs(ring.radius - candidate.radius) < Math.max(1, candidate.radius * 0.09))) continue;
        rings.push(candidate);
    }
    return rings;
}

function supplementCircularCenters(bases, roads, exclusions, width, height, reserved) {
    const obstacles = protectedGround(exclusions, roads.slice(3).flat());
    const plans = [...reserved];
    // Process the innermost observed ring of a distinct hub first. Concentric
    // neighborhood streets belong to the same hub, so only one civic center is formed.
    const rings = findCircularRings(bases, roads).sort((a, b) => a.radius - b.radius);
    for (const observed of rings) {
        const { center } = observed;
        if (plans.some(plan => center.distanceToSquared(plan.center) <=
            Math.max(5, Math.min(plan.radius, observed.radius) * 0.75) ** 2)) continue;
        // Below this physical radius a park, usable plaza and two travel lanes
        // cannot share a disk. Expand a tiny loop to the smallest feasible layout.
        const preferred = Math.max(22, observed.radius);
        const radius = preferred;
        const transitionRadius = radius + Math.min(14, Math.max(8, radius * 0.32));
        const margin = transitionRadius + 5;
        if (center.x < margin || center.y < margin || center.x > width - margin || center.y > height - margin) continue;
        const probe = factory.createPoint(coordinate(center));
        if (obstacles.some(obstacle => obstacle.isWithinDistance(probe, margin)) ||
            plans.some(plan => center.distanceToSquared(plan.center) <= (transitionRadius + plan.transitionRadius + 3) ** 2)) continue;
        plans.push({ center, radius, transitionRadius, fieldSize: Math.max(radius * 2, observed.radius), observedRadius: observed.radius });
    }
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

// Trim both legs of a degree-two corner and join them with a tangent quadratic.
function smoothJoin(first, second) {
    const corner = first.at(-1);
    const trim = Math.min(9, Math.sqrt(first.at(-2).distanceToSquared(corner)) * 0.45,
        routeShape(second).getLength() * 0.42);
    if (trim < 1) return first.concat(second.slice(1));
    const a = corner.clone().add(first.at(-2).clone().sub(corner).normalize().multiplyScalar(trim));
    let remaining = trim, index = 1;
    while (index < second.length - 1 && remaining > Math.sqrt(second[index].distanceToSquared(second[index - 1]))) {
        remaining -= Math.sqrt(second[index].distanceToSquared(second[index - 1]));
        index++;
    }
    const b = second[index - 1].clone().add(second[index].clone().sub(second[index - 1]).normalize().multiplyScalar(remaining));
    const curve = Array.from({ length: 9 }, (_, i) => {
        const t = i / 8, u = 1 - t;
        return new Vector(u * u * a.x + 2 * u * t * corner.x + t * t * b.x,
            u * u * a.y + 2 * u * t * corner.y + t * t * b.y);
    });
    return first.slice(0, -1).concat(curve, second.slice(index));
}

// Close approaches join a short collector outside the circulatory roadway.
// Only the representative connects directly to the ring.
function connectCluster(cluster, center, transitionRadius, groups, smooth = false) {
    const { entry, members } = cluster;
    const nodes = [entry];
    const shared = new Set();
    for (const member of [...members].sort((a, b) => b.priority - a.priority)) {
        if (member === entry) continue;
        const near = nodes.find(node => node.at.distanceToSquared(member.at) < 6 ** 2);
        if (near) { snapEntry(member, near.at); shared.add(near); }
        else nodes.push(member);
    }
    nodes.sort((a, b) => signedGap(a.angle, entry.angle) - signedGap(b.angle, entry.angle));
    if (nodes.length > 1) {
        const collector = [nodes[0].at];
        const arcs = [];
        for (let i = 1; i < nodes.length; i++) {
            const from = nodes[i - 1], to = nodes[i];
            const gap = signedGap(to.angle, from.angle);
            const steps = Math.max(1, Math.ceil(Math.abs(gap) * transitionRadius / 3));
            const arc = [from.at];
            for (let j = 1; j < steps; j++) arc.push(atAngle(center, transitionRadius, from.angle + gap * j / steps));
            arc.push(to.at);
            arcs.push(arc);
            collector.push(...arc.slice(1));
        }
        if (!smooth) { groups[2].push(collector); return; }
        // At a terminal collector bend there are only two legs. Keep the
        // incoming road's class and lane configuration through the entire bend.
        const used = new Set();
        for (const [index, node] of [[0, nodes[0]], [arcs.length - 1, nodes.at(-1)]]) {
            if (node === entry || shared.has(node) || used.has(index)) continue;
            const source = groups[node.kind];
            if (!source.includes(node.piece) || node.piece.length < 2) continue;
            const probe = factory.createPoint(coordinate(node.at));
            if (groups.flat().some(route => route !== node.piece && route.length > 1 &&
                routeShape(route).isWithinDistance(probe, 0.08))) continue;
            const terminal = index === 0 && node === nodes[0];
            const arc = terminal ? arcs[index] : [...arcs[index]].reverse();
            const incoming = node.start ? [...node.piece].reverse() : node.piece;
            const joined = smoothJoin(incoming, arc);
            node.piece.splice(0, node.piece.length, ...(node.start ? joined.reverse() : joined));
            used.add(index);
        }
        for (let i = 0; i < arcs.length; i++) if (!used.has(i)) groups[2].push(arcs[i]);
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

export function planRadialCenters(bases, roads, exclusions, width, height, reserved = null, repairSmallRings = false) {
    const obstacles = protectedGround(exclusions, roads.slice(3).flat());
    const initial = reserved ?? reserveRadialCenters(bases, exclusions, roads.slice(3).flat(), width, height, false, repairSmallRings);
    const plans = repairSmallRings ? supplementCircularCenters(bases, roads, exclusions, width, height, initial) : initial;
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
            connectCluster(cluster, center, transitionRadius, groups, repairSmallRings);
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
            approaches: bearings.map(bearing => atAngle(center, radius, bearing)), roundabout: true,
            ...(repairSmallRings && { smoothApproaches: true }),
            ...(plan.observedRadius !== undefined && { observedRadius: plan.observedRadius }) });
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
