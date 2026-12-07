// SPDX-License-Identifier: LGPL-3.0-only
import * as isect from 'isect';
import Vector from './vector';

interface Segment {
    from: Vector;
    to: Vector;
    route: number;
    index: number;
    offset: number;
    length: number;
    direction: Vector;
}

interface Trim {
    segment: Segment;
    distance: number;
    point: Vector;
    through: Segment;
}

const epsilon = 1e-7;

export function trimJunctionOvershoot(routes: Vector[][], trimmableRoutes: number, limit: number) {
    const closed = routes.map(route => route.length > 2 && route[0].equals(route[route.length - 1]));
    const lengths = [];
    const segments: Segment[] = [];
    routes.forEach((route, id) => {
        let offset = 0;
        for (let index = 0; index + 1 < route.length; index++) {
            const from = route[index], to = route[index + 1];
            const direction = to.clone().sub(from);
            const length = direction.length();
            if (length <= epsilon) continue;
            segments.push({ from, to, route: id, index, offset, length, direction: direction.divideScalar(length) });
            offset += length;
        }
        lengths[id] = offset;
    });
    const starts = new Map<number, Trim>();
    const ends = new Map<number, Trim>();
    if (limit > 0 && segments.length) {
        for (const hit of isect.bush(segments).run()) {
            const point = new Vector(hit.point.x, hit.point.y);
            const legs = hit.segments as Segment[];
            for (const leg of legs) {
                const length = lengths[leg.route];
                if (leg.route >= trimmableRoutes || closed[leg.route] || length <= 2 * limit) continue;
                const at = (segment: Segment) => segment.offset + point.clone().sub(segment.from).dot(segment.direction);
                const along = at(leg);
                if (along <= epsilon || length - along <= epsilon || Math.min(along, length - along) > limit) continue;
                // A through street continues beyond the splice in both directions.
                const through = legs.find(other => {
                    if (other.route === leg.route || Math.abs(other.direction.cross(leg.direction)) < 0.25) return false;
                    const atOther = at(other);
                    return closed[other.route] || Math.min(atOther, lengths[other.route] - atOther) > limit;
                });
                if (!through) continue;
                const nearStart = along < length / 2;
                const edits = nearStart ? starts : ends;
                const distance = nearStart ? along : length - along;
                // Only remove the tail past the last junction, preserving nearby connections.
                if ((edits.get(leg.route)?.distance ?? Infinity) > distance) edits.set(leg.route, { segment: leg, distance, point, through });
            }
        }
    }
    const anchors = new Map<number, Map<number, Trim[]>>();
    for (const trim of [...starts.values(), ...ends.values()]) {
        const { route, index } = trim.through;
        if (!anchors.has(route)) anchors.set(route, new Map());
        const edits = anchors.get(route);
        if (!edits.has(index)) edits.set(index, []);
        edits.get(index).push(trim);
    }
    const trimmed = routes.map((route, id) => {
        const start = starts.get(id), end = ends.get(id);
        const edits = anchors.get(id);
        if (!start && !end && !edits) return route;
        const first = start ? start.segment.index : 0;
        const last = end ? end.segment.index + 1 : route.length;
        const points = route.slice(first, last).flatMap((point, i) => {
            const index = first + i;
            const junctions = (edits?.get(index) ?? []).map(trim => trim.point)
                .sort((a, b) => point.distanceToSquared(a) - point.distanceToSquared(b));
            return [i === 0 && start ? start.point : point, ...junctions];
        });
        if (end) points.push(end.point);
        return points
            .filter((point, i, points) => i === 0 || point.distanceToSquared(points[i - 1]) > epsilon ** 2);
    });
    return { routes: trimmed, trimmedEnds: starts.size + ends.size };
}
