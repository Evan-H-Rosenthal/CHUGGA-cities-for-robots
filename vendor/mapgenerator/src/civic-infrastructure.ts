// SPDX-License-Identifier: LGPL-3.0-only
// Reserved civic infrastructure for the upstream streamline experiment.
import * as jsts from 'jsts';
import * as isect from 'isect';
import Vector from './vector';
import { precisionOverlay } from './blocks';

const factory = new jsts.geom.GeometryFactory();
const tau = Math.PI * 2;
const coord = (p: Vector) => new jsts.geom.Coordinate(p.x, p.y);
const vector = (p) => new Vector(p.x, p.y);
const point = (p: Vector) => factory.createPoint(coord(p));
const shape = (route: Vector[]) => factory.createLineString(route.map(coord));
const length = (route: Vector[]) => route.slice(1).reduce((sum, p, i) => sum + p.distanceTo(route[i]), 0);
const at = (center: Vector, radius: number, angle: number) => center.clone().add(new Vector(Math.cos(angle), Math.sin(angle)).multiplyScalar(radius));
const gap = (a: number, b: number) => Math.abs((((a - b + Math.PI) % tau + tau) % tau) - Math.PI);
const jsonPoint = (p: Vector) => ({ x: p.x, y: p.y });

function ring(center: Vector, radius: number, bearings: number[] = []) {
    const regular = Array.from({ length: 64 }, (_, i) => (i + 0.37) / 64 * tau);
    const angles = [...regular.filter(a => bearings.every(b => gap(a, b) > 0.0001)), ...bearings].sort((a, b) => a - b);
    const vertices = angles.map(a => at(center, radius, a));
    return [...vertices, vertices[0].clone()];
}

function polygon(route: Vector[]) {
    const coords = route.map(coord);
    if (!coords[0].equals2D(coords.at(-1))) coords.push(coords[0]);
    return factory.createPolygon(factory.createLinearRing(coords), []).buffer(0);
}

function sampleRoute(route: Vector[], step: number) {
    return route.slice(1).flatMap((end, i) => {
        const start = route[i], n = Math.max(1, Math.ceil(start.distanceTo(end) / step));
        return Array.from({ length: n }, (_, j) => start.clone().add(end.clone().sub(start).multiplyScalar(j / n)));
    }).concat(route.at(-1));
}

function distanceToSegment(p: Vector, a: Vector, b: Vector) {
    const d = b.clone().sub(a), squared = d.lengthSq();
    const t = squared ? Math.max(0, Math.min(1, p.clone().sub(a).dot(d) / squared)) : 0;
    return p.distanceTo(a.clone().add(d.multiplyScalar(t)));
}

// Select actual, separated junctions before primary road integration. The
// planned rings, inter-ring streets and short approach arms remain fixed.
export function createCivicInfrastructure(plans, field, width, height, exclusions, protectedRoads, step) {
    const water = exclusions.filter(p => p.length >= 3).map(polygon);
    const protectedShapes = water.concat(protectedRoads.filter(r => r.length >= 2).map(r => shape(r).buffer(4)));
    const districts = [], portals = [], fixed = [[], [], []];
    for (const plan of plans ?? []) {
        const { center, radius, transitionRadius, fieldSize, outerCollector } = plan;
        const accessRadius = outerCollector ? transitionRadius : radius;
        const count = Math.min(8, Math.max(4, Math.round(tau * accessRadius / 53)));
        const candidates = [];
        for (let sector = 0; sector < count; sector++) {
            const mid = (sector + 0.5) * tau / count;
            const choices = [];
            for (let j = -3; j <= 3; j++) {
                const angle = (mid + j * tau / count / 12 + tau) % tau;
                const node = at(center, accessRadius, angle);
                const direction = node.clone().sub(center).normalize();
                for (const armLength of [20, 14, 8]) {
                    const tip = at(center, accessRadius + armLength, angle);
                    const seed = at(center, accessRadius + armLength + 14, angle);
                    if (tip.x < 5 || tip.y < 5 || tip.x > width - 5 || tip.y > height - 5) continue;
                    const arm = shape([node, tip]);
                    if (protectedShapes.some(blocked => blocked.intersects(arm.buffer(2)))) continue;
                    if (plans.some(other => other !== plan &&
                        distanceToSegment(other.center, node, tip) < other.transitionRadius + 5)) continue;
                    const tensor = field.samplePoint(tip);
                    const majorScore = Math.abs(tensor.getMajor().dot(direction));
                    const minorScore = Math.abs(tensor.getMinor().dot(direction));
                    choices.push({ angle, node, tip, seed, major: majorScore >= minorScore,
                        score: Math.max(majorScore, minorScore) + armLength / 150 - Math.abs(j) * 0.025 });
                    break;
                }
            }
            choices.sort((a, b) => b.score - a.score);
            const selected = choices.find(choice => candidates.every(other => gap(other.angle, choice.angle) * accessRadius >= 17));
            if (selected) candidates.push(selected);
        }
        // The inner ring receives a smaller subset of radial links when a
        // developable outer ring is possible.
        const inner = outerCollector ? candidates.filter((_, i) => i % 2 === 0) : candidates;
        const bearings = inner.map(portal => portal.angle);
        const outer = ring(center, radius, bearings);
        fixed[2].push(outer);
        const accessRing = outerCollector ? ring(center, accessRadius, candidates.map(portal => portal.angle)) : outer;
        if (outerCollector) {
            fixed[2].push(accessRing);
            for (const [i, portal] of inner.entries()) {
                fixed[i % 2 === 0 ? 1 : 2].push([at(center, radius, portal.angle), portal.node]);
            }
        }
        const parkRadius = radius - 16;
        const park = ring(center, parkRadius);
        const bearing = bearings[0] ?? 0;
        const paths = [bearing, bearing + Math.PI / 2].map(angle => [-1, 1].map(sign => at(center, sign * (parkRadius + 4), angle)));
        const district = { center, radius, parkRadius, transitionRadius, accessRadius, fieldSize, outerCollector,
            outer, accessRing, park, paths, approaches: bearings.map(angle => at(center, radius, angle)),
            roundabout: true, smoothApproaches: true, rebuiltGraph: true, upstream: true,
            reserved: ring(center, accessRadius), transition: ring(center, transitionRadius),
            plazaBoundary: ring(center, radius - 3.05), portals: candidates };
        districts.push(district);
        for (const portal of candidates) {
            portal.district = district;
            portals.push(portal);
        }
    }
    const samples = [...fixed.flat(), ...portals.map(portal => [portal.node, portal.tip])]
        .map(route => sampleRoute(route, Math.min(step, 2)));
    const blocked = (p: Vector) => districts.some(d => p.distanceToSquared(d.center) < (d.accessRadius - 0.1) ** 2);
    const canConnect = (a: Vector, b: Vector) => districts.every(d =>
        distanceToSegment(d.center, a, b) >= d.accessRadius - 0.12);
    const suppressTangent = (p: Vector, direction: Vector) => districts.some(d => {
        const radial = p.clone().sub(d.center), radius = radial.length();
        return radius > d.accessRadius + 4 && radius < d.accessRadius + 16 &&
            Math.abs(radial.normalize().dot(direction.clone().normalize())) < 0.32;
    });
    return { districts, portals, fixed, samples, blocked, canConnect, suppressTangent, water };
}

function cubic(a: Vector, b: Vector, startDirection: Vector, endDirection: Vector) {
    const distance = a.distanceTo(b);
    if (distance < 0.12) return [a, b];
    const reach = Math.min(distance * 0.42, 25);
    const c = a.clone().add(startDirection.clone().normalize().multiplyScalar(reach));
    const d = b.clone().sub(endDirection.clone().normalize().multiplyScalar(reach));
    const steps = Math.max(6, Math.ceil(distance / 2));
    return Array.from({ length: steps + 1 }, (_, i) => {
        if (i === 0) return a;
        if (i === steps) return b;
        const t = i / steps, u = 1 - t;
        return new Vector(u ** 3 * a.x + 3 * u * u * t * c.x + 3 * u * t * t * d.x + t ** 3 * b.x,
            u ** 3 * a.y + 3 * u * u * t * c.y + 3 * u * t * t * d.y + t ** 3 * b.y);
    });
}

function curvature(route: Vector[]) {
    let maxTurn = 0, minRadius = Infinity;
    for (let i = 1; i + 1 < route.length; i++) {
        const u = route[i].clone().sub(route[i - 1]), v = route[i + 1].clone().sub(route[i]);
        const a = u.length(), b = v.length();
        if (a < 0.05 || b < 0.05) continue;
        const turn = Math.abs(Vector.angleBetween(u, v));
        maxTurn = Math.max(maxTurn, turn * 180 / Math.PI);
        if (turn > 0.005) minRadius = Math.min(minRadius, route[i - 1].distanceTo(route[i + 1]) / (2 * Math.sin(turn)));
    }
    return { maxTurn, minRadius: Number.isFinite(minRadius) ? minRadius : null };
}

function closestOnRoute(route, at) {
    const probe = point(at), geometry = shape(route);
    const position = vector(jsts.operation.distance.DistanceOp.nearestPoints(probe, geometry)[1]);
    return { at: position, distance: position.distanceTo(at), geometry };
}

function validConnector(route, infrastructure, obstacles, allowed = []) {
    // The curve must remain outside every reserved disk, avoid water, and
    // meet other centerlines only at the intended terminal junction.
    if (route.slice(1).some((p, i) => !infrastructure.canConnect(route[i], p))) return false;
    const geometry = shape(route);
    if (!geometry.isSimple() || infrastructure.water.some(water => water.intersects(geometry))) return false;
    const metrics = curvature(route);
    if (metrics.maxTurn > 55 || metrics.minRadius !== null && metrics.minRadius < 2.5) return false;
    for (const other of obstacles) {
        if (allowed.includes(other) || other.length < 2) continue;
        const obstacle = shape(other);
        if (!geometry.getEnvelopeInternal().intersects(obstacle.getEnvelopeInternal())) continue;
        if (geometry.intersects(obstacle)) {
            const overlap = precisionOverlay((a, b) => a.intersection(b), geometry, obstacle);
            const terminal = point(route[0]).buffer(0.12).union(point(route.at(-1)).buffer(0.12));
            if (!overlap.isEmpty() && Array.from({ length: overlap.getNumGeometries() }, (_, i) => overlap.getGeometryN(i))
                .some(part => !terminal.covers(part))) return false;
        }
    }
    return true;
}

function insertVertex(route, at) {
    const existing = route.find(p => p.distanceToSquared(at) < 1e-10);
    if (existing) return existing;
    const i = route.slice(1).findIndex((p, j) => distanceToSegment(at, route[j], p) < 1e-5);
    if (i < 0) return at;
    route.splice(i + 1, 0, at);
    return at;
}

function alignNativeApproach(portal, entry, infrastructure, obstacles) {
    const route = entry.route;
    const ordered = entry.start ? [...route] : [...route].reverse();
    // Choose among bounded trims of the approach's first leg. A larger turning
    // radius is preferred, but a trim must never erase an existing junction.
    const original = ordered[0], next = ordered[1];
    const heading = next.clone().sub(original).normalize();
    const radial = portal.node.clone().sub(portal.district.center).normalize();
    const idealRadius = [12, 9, 5.5][entry.kind];
    const choices = [];
    for (const trim of [...new Set([0, Math.min(8, original.distanceTo(next) * 0.45), Math.min(14, original.distanceTo(next) * 0.7)])]) {
        const target = original.clone().add(heading.clone().multiplyScalar(trim));
        if (target.distanceTo(portal.tip) > 60 || target.clone().sub(portal.node).dot(radial) < 0) continue;
        if (trim > 0.05) {
            const removed = shape([original, target]);
            if (obstacles.some(other => other !== route && other.length > 1 && shape(other).intersects(removed))) continue;
        }
        const connector = [portal.node, ...cubic(portal.tip, target, radial, heading)]
            .filter((p, i, values) => !i || p.distanceToSquared(values[i - 1]) > 1e-10);
        const combined = connector.concat(ordered.slice(1));
        if (!validConnector(connector, infrastructure, obstacles, [route]) || !shape(combined).isSimple()) continue;
        const metrics = curvature(combined.slice(0, connector.length + 1));
        if (metrics.maxTurn > 55 || metrics.minRadius !== null && metrics.minRadius < 2.5) continue;
        const score = Math.min(metrics.minRadius ?? idealRadius, idealRadius) / idealRadius - metrics.maxTurn / 180 - trim / 150;
        choices.push({ combined, connector, metrics, score });
    }
    choices.sort((a, b) => b.score - a.score);
    const selected = choices[0];
    if (!selected) return null;
    route.splice(0, route.length, ...(entry.start ? selected.combined : selected.combined.reverse()));
    return { ...selected.metrics, geometry: selected.connector.map(jsonPoint), kind: entry.kind, source: 'streamline' };
}

function connectToRoad(portal, candidates, infrastructure, obstacles) {
    const radial = portal.tip.clone().sub(portal.node).normalize();
    for (const candidate of candidates) {
        const route = candidate.route;
        const nearest = closestOnRoute(route, portal.tip);
        if (nearest.distance > 85 || nearest.at.clone().sub(portal.tip).dot(radial) < -0.5) continue;
        const segment = route.slice(1).map((p, i) => ({ a: route[i], b: p,
            distance: distanceToSegment(nearest.at, route[i], p) })).sort((a, b) => a.distance - b.distance)[0];
        const tangent = segment.b.clone().sub(segment.a).normalize();
        const perpendicular = new Vector(-tangent.y, tangent.x);
        if (nearest.at.clone().sub(portal.tip).dot(perpendicular) < 0) perpendicular.negate();
        const connector = [portal.node, ...cubic(portal.tip, nearest.at, radial, perpendicular)];
        if (!validConnector(connector, infrastructure, obstacles)) continue;
        connector[connector.length - 1] = insertVertex(route, nearest.at);
        return { route: connector, kind: Math.max(1, candidate.kind), metrics: {
            ...curvature(connector), geometry: connector.map(jsonPoint), kind: Math.max(1, candidate.kind), source: 'connector',
        } };
    }
    return null;
}

function nodeRoads(groups, districts) {
    const segments = [], routes = groups.flat().filter(route => route.length >= 2);
    for (const [route, points] of routes.entries()) for (let i = 1; i < points.length; i++) {
        if (points[i - 1].distanceToSquared(points[i]) > 1e-10)
            segments.push({ from: points[i - 1], to: points[i], route, segment: i - 1 });
    }
    const edits = new Map(), junctions = new Map();
    const nearDistrict = at => districts.some(d => at.distanceToSquared(d.center) <= (d.accessRadius + 80) ** 2);
    for (const hit of isect.bush(segments).run()) {
        const at = vector(hit.point);
        if (!nearDistrict(at)) continue;
        // The upstream intersection library can report the infinite-line
        // intersection of nearly collinear segments beyond their endpoints.
        // Insert only points which actually lie on both finite segments.
        const legs = hit.segments.filter(leg => distanceToSegment(at, leg.from, leg.to) <= 1e-5);
        if (new Set(legs.map(leg => leg.route)).size < 2) continue;
        const key = at.x.toFixed(6) + ',' + at.y.toFixed(6);
        const record = junctions.get(key) ?? { at, routes: new Set() };
        for (const leg of legs) {
            record.routes.add(leg.route);
            const index = leg.route + ':' + leg.segment;
            if (!edits.has(index)) edits.set(index, []);
            edits.get(index).push(record.at);
        }
        junctions.set(key, record);
    }
    for (const [id, route] of routes.entries()) {
        const points = route.slice(1).flatMap((end, i) => {
            const a = route[i];
            const values = (edits.get(id + ':' + i) ?? []).slice().sort((p, q) => a.distanceToSquared(p) - a.distanceToSquared(q));
            const canonicalStart = values.find(p => p.distanceToSquared(a) <= 1e-12) ?? a;
            return [canonicalStart, ...values.filter(p => p.distanceToSquared(a) > 1e-12 && p.distanceToSquared(end) > 1e-12)];
        }).concat((edits.get(id + ':' + (route.length - 2)) ?? [])
            .find(p => p.distanceToSquared(route.at(-1)) <= 1e-12) ?? route.at(-1));
        route.splice(0, route.length, ...points.filter((p, i) => !i || p.distanceToSquared(points[i - 1]) > 1e-12));
    }
    return [...junctions.values()].map(record => {
        const directions = [];
        for (const id of record.routes) {
            const route = routes[id];
            for (const [i, p] of route.entries()) if (p.distanceToSquared(record.at) < 1e-9) {
                for (const adjacent of [route[i - 1], route[i + 1]]) if (adjacent && adjacent.distanceToSquared(p) > 1e-8)
                    directions.push(adjacent.clone().sub(p).angle());
            }
        }
        let minimumAngle = 180;
        for (let i = 0; i < directions.length; i++) for (let j = 0; j < i; j++)
            minimumAngle = Math.min(minimumAngle, gap(directions[i], directions[j]) * 180 / Math.PI);
        return { at: jsonPoint(record.at), roadCount: record.routes.size, legCount: directions.length, minimumAngle };
    });
}

function graphDiagnostics(groups, infrastructure, approaches) {
    const routes = groups.flat(), shapes = routes.map(shape);
    const near = at => infrastructure.districts.some(d => at.distanceToSquared(d.center) <= (d.accessRadius + 55) ** 2);
    const parent = routes.map((_, i) => i);
    const root = i => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
    const junctions = nodeRoads(groups, infrastructure.districts);
    for (let i = 0; i < routes.length; i++) for (let j = 0; j < i; j++) {
        if (!shapes[i].getEnvelopeInternal().intersects(shapes[j].getEnvelopeInternal())) continue;
        if (shapes[i].isWithinDistance(shapes[j], 0.0001)) parent[root(i)] = root(j);
    }
    const dangling = [], fragments = [], invalidJunctions = [];
    const civicComponents = new Set();
    for (const district of infrastructure.districts) {
        const i = routes.findIndex(route => route === district.outer);
        if (i >= 0) civicComponents.add(root(i));
    }
    const disconnected = new Map();
    for (const [i, route] of routes.entries()) {
        if (route[0].equals(route.at(-1))) continue;
        let dead = 0;
        for (const at of [route[0], route.at(-1)]) if (near(at)) {
            const probe = point(at);
            if (!shapes.some((other, j) => j !== i && other.isWithinDistance(probe, 0.001))) {
                dangling.push(jsonPoint(at)); dead++;
            }
        }
        if (dead && length(route) < 35) fragments.push({ at: jsonPoint(route[0]), length: length(route) });
        if (route.some(near) && !civicComponents.has(root(i))) disconnected.set(root(i), jsonPoint(route.find(near)));
    }
    for (const junction of junctions) {
        if (junction.roadCount > 4 || junction.legCount > 6) invalidJunctions.push({ ...junction, reason: 'Excessive road branches' });
        else if (junction.minimumAngle < 12) invalidJunctions.push({ ...junction, reason: 'Acute or overlapping approach' });
    }
    for (const district of infrastructure.districts) {
        if (district.connected.length < 2) invalidJunctions.push({ at: jsonPoint(district.center), reason: 'Fewer than two exterior connections' });
    }
    for (const approach of approaches) if (approach.maxTurn > 55 || approach.minRadius !== null && approach.minRadius < 2.5)
        invalidJunctions.push({ at: approach.geometry[0], reason: 'Approach curvature' });
    const tightApproaches = approaches.flatMap(approach => {
        const preferredRadius = [12, 9, 5.5][approach.kind];
        return approach.minRadius !== null && approach.minRadius < preferredRadius
            ? [{ at: approach.geometry[Math.floor(approach.geometry.length / 2)],
                minRadius: approach.minRadius, preferredRadius }] : [];
    });
    return { disconnectedRoads: [...disconnected.values()], dangling, fragments, invalidJunctions, junctions,
        approaches, tightApproaches, connectedPortals: approaches.filter(a => a.source !== 'additional-streamline').length,
        additionalJunctions: approaches.filter(a => a.source === 'additional-streamline').length, reservedPortals: infrastructure.portals.length };
}

// Fixed street geometry is present during every RK4 pass. Reconciliation is
// limited to approach endpoints and leftover fragments, before block extraction.
export function finishCivicInfrastructure(groups, source) {
    groups = groups.map(group => group.map(route => route.map(p => p.clone())));
    const core = new Map();
    const fixed = source.fixed.map(group => group.map(route => {
        const copy = route.map(p => p.clone());
        core.set(route, copy);
        return copy;
    }));
    const districts = source.districts.map(district => ({ ...district, outer: core.get(district.outer),
        accessRing: core.get(district.accessRing), connected: [] }));
    const portals = source.portals.map(portal => ({ ...portal,
        district: districts[source.districts.indexOf(portal.district)] }));
    const infrastructure = { ...source, fixed, districts, portals };
    const candidates = groups.flatMap((group, kind) => group.map(route => ({ route, kind })));
    const outside = candidates.filter(entry => entry.kind < 3 && entry.route.length > 1);
    const obstacles = groups.flat().concat(infrastructure.fixed.flat());
    const approaches = [], usedEndpoints = new Set();
    for (const portal of [...infrastructure.portals].sort((a, b) => b.score - a.score)) {
        const endpoints = outside.flatMap(entry => [true, false].flatMap(start => {
            const route = entry.route, at = start ? route[0] : route.at(-1);
            if (route[0].equals(route.at(-1)) || usedEndpoints.has(at) || at.distanceTo(portal.tip) > 50) return [];
            const probe = point(at);
            if (outside.some(other => other.route !== route && shape(other.route).isWithinDistance(probe, 0.08))) return [];
            return [{ ...entry, start, at, score: at.distanceTo(portal.tip) + entry.kind * 12 }];
        })).sort((a, b) => a.score - b.score);
        let accepted = false;
        for (const entry of endpoints) {
            const metrics = alignNativeApproach(portal, entry, infrastructure, obstacles);
            if (!metrics) continue;
            usedEndpoints.add(entry.start ? entry.route[0] : entry.route.at(-1));
            approaches.push(metrics); portal.district.connected.push(portal.node); accepted = true; break;
        }
        if (!accepted) {
            const nearby = candidates.filter(entry => entry.route.length >= 2)
                .map(entry => ({ ...entry, distance: shape(entry.route).distance(point(portal.tip)) }))
                .filter(entry => entry.distance <= 85).sort((a, b) => a.distance + a.kind * 4 - b.distance - b.kind * 4);
            const connector = connectToRoad(portal, nearby, infrastructure, obstacles);
            if (connector) {
                groups[connector.kind].push(connector.route);
                obstacles.push(connector.route);
                candidates.push({ route: connector.route, kind: connector.kind });
                approaches.push(connector.metrics);
                portal.district.connected.push(portal.node);
            }
        }
    }
    // Native integration may reach a well-aligned location between reserved
    // approach arms. Admit an additional junction only when its arc spacing is
    // sufficient, inserting the exact node on the existing ring segment.
    const loose = outside.flatMap(entry => [true, false].map(start => ({
        ...entry, start, at: start ? entry.route[0] : entry.route.at(-1),
    }))).sort((a, b) => a.kind - b.kind);
    for (const entry of loose) {
        const at = entry.start ? entry.route[0] : entry.route.at(-1);
        if (entry.route[0].equals(entry.route.at(-1))) continue;
        const district = districts.find(d => Math.abs(at.distanceTo(d.center) - d.accessRadius) < 25);
        if (!district?.accessRing) continue;
        const probe = point(at);
        if (obstacles.some(other => other !== entry.route && other.length > 1 && shape(other).isWithinDistance(probe, 0.08))) continue;
        const nearest = closestOnRoute(district.accessRing, at);
        const radial = nearest.at.clone().sub(district.center).normalize();
        const next = entry.start ? entry.route[1] : entry.route.at(-2);
        if (next.clone().sub(at).normalize().dot(radial) < 0.4) continue;
        const nodeAngle = radial.angle();
        if (district.connected.some(node => gap((node.clone().sub(district.center).angle() + tau) % tau, (nodeAngle + tau) % tau) * district.accessRadius < 20)) continue;
        const portal = { node: nearest.at, tip: nearest.at, district };
        const metrics = alignNativeApproach(portal, entry, infrastructure, obstacles);
        if (!metrics) continue;
        insertVertex(district.accessRing, nearest.at);
        district.connected.push(nearest.at);
        approaches.push({ ...metrics, source: 'additional-streamline' });
    }
    for (let kind = 0; kind < 3; kind++) groups[kind].push(...infrastructure.fixed[kind]);
    const all = groups.flat();
    // Repair remaining short gaps to external receiving roads. A direct civic
    // connection is only allowed through the spaced portal selection above.
    const civicRings = new Set(districts.flatMap(d => [d.outer, d.accessRing]));
    for (const entry of loose) {
        const route = entry.route, at = entry.start ? route[0] : route.at(-1);
        if (route[0].equals(route.at(-1)) || !districts.some(d => Math.abs(at.distanceTo(d.center) - d.accessRadius) < 40)) continue;
        const probe = point(at);
        if (all.some(other => other !== route && other.length > 1 && shape(other).isWithinDistance(probe, 0.08))) continue;
        const heading = at.clone().sub(entry.start ? route[1] : route.at(-2)).normalize();
        const nearby = all.filter(other => other !== route && !civicRings.has(other) && other.length > 1 &&
            shape(other).isWithinDistance(probe, 15)).map(other => ({ other, ...closestOnRoute(other, at) }))
            .sort((a, b) => a.distance - b.distance);
        for (const target of nearby) {
            const direction = target.at.clone().sub(at).normalize();
            if (target.distance > 1.5 && heading.dot(direction) < 0.3) continue;
            const terminal = target.at;
            const connector = target.distance < 1.5 ? [at, terminal] : cubic(at, terminal, heading, direction);
            if (!validConnector(connector, infrastructure, all, [route])) continue;
            connector[connector.length - 1] = insertVertex(target.other, terminal);
            if (entry.start) route.unshift(...connector.slice(1).reverse());
            else route.push(...connector.slice(1));
            break;
        }
    }
    // If a blocked approach cannot join a properly spaced junction, remove
    // its useless terminal tail back to the last actual intersection. Keep
    // substantial streets and ordinary cul-de-sacs outside the civic zone.
    nodeRoads(groups, districts);
    let trimmedTails = 0;
    for (const entry of loose) {
        const route = entry.route;
        if (route.length < 2 || route[0].equals(route.at(-1))) continue;
        const ordered = entry.start ? route : [...route].reverse();
        const at = ordered[0];
        if (!districts.some(d => Math.abs(at.distanceTo(d.center) - d.accessRadius) < 20)) continue;
        const others = all.filter(other => other !== route && other.length > 1).map(shape);
        if (others.some(other => other.isWithinDistance(point(at), 0.001))) continue;
        let distance = 0;
        for (let i = 1; i < ordered.length - 1; i++) {
            distance += ordered[i].distanceTo(ordered[i - 1]);
            if (distance > (entry.kind < 2 ? 65 : 48)) break;
            if (!others.some(other => other.isWithinDistance(point(ordered[i]), 0.0001))) continue;
            const retained = ordered.slice(i);
            route.splice(0, route.length, ...(entry.start ? retained : retained.reverse()));
            trimmedTails++;
            break;
        }
    }
    // Very short, entirely isolated remnants are unsuitable street parcels.
    for (let kind = 0; kind < 3; kind++) groups[kind] = groups[kind].filter(route => {
        if (route.length < 2) return false;
        if (length(route) >= 30 || infrastructure.fixed[kind].includes(route)) return true;
        if (!infrastructure.districts.some(d => route.some(p => p.distanceTo(d.center) < d.accessRadius + 30))) return true;
        const geometry = shape(route);
        return all.some(other => other !== route && other.length >= 2 && geometry.isWithinDistance(shape(other), 0.001));
    });
    const diagnostics = { ...graphDiagnostics(groups, infrastructure, approaches), trimmedTails };
    const centers = infrastructure.districts.map(district => ({
        ...district, approaches: district.outerCollector ? district.approaches : district.connected,
        repairedEndpoints: district.connected.length,
    }));
    return { groups, centers, diagnostics };
}
