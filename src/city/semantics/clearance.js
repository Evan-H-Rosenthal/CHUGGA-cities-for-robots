
import { containsPoint, edges, line, point, polygons, spatialIndex, write } from './geometry.js';

import { robotDefaults, validRobot } from './robot.js';

function components(geometry) {
  return polygons(geometry).sort((a, b) => b.getArea() - a.getArea());
}

function findComponent(geometries) {
  const find = spatialIndex(geometries.map((shape, i) => ({
    shape, id: i + 1, contains: containsPoint(shape),
  })), item => item.shape);
  return at => find(at).find(component => component.contains(at));
}

function boundaryDistance(component, geometry) {
  component.findEdges ??= spatialIndex(edges(component.shape.getBoundary()));
  let distance = Infinity;
  for (let range = 2; ; range *= 2) {
    for (const edge of component.findEdges(geometry, range)) {
      distance = Math.min(distance, edge.distance(geometry));
    }
    if (distance <= range) break;
  }
  return distance;
}

export function evaluateClearance(model, robot = robotDefaults) {
  if (!validRobot(robot)) throw new RangeError('Robot dimensions are outside the supported range.');
  const { pedestrian, paths, crossingLinks, entrances, bridges = [], parkLinks = [], pathParts, traversable } = model;
  // Fit the enclosing disk of the robot including clearance, allowing arbitrary heading.
  const radius = Math.hypot(robot.width, robot.length) / 2 + robot.margin;
  const raw = components(traversable);
  const clear = raw.flatMap(shape => polygons(shape.buffer(-radius))).sort((a, b) => b.getArea() - a.getArea());
  const findRaw = findComponent(raw);
  const findClear = findComponent(clear);
  const findPath = findComponent(pathParts);
  const pathEntries = pathParts.map((shape, i) => ({
    id: i + 1, area: shape.getArea(), geometry: write(shape), connected: false, robotAccessible: false,
  }));

  function trace(coords) {
    const geometry = line(coords);
    const from = point(coords[0]), to = point(coords.at(-1));
    const start = findRaw(from), end = findRaw(to);
    const width = start && end && start.id === end.id ? 2 * boundaryDistance(start, geometry) : 0;
    const connected = width > 1e-8;
    const clearStart = findClear(from), clearEnd = findClear(to);
    const navigable = Boolean(connected && width + 1e-8 >= 2 * radius && clearStart && clearEnd &&
      clearStart.id === clearEnd.id && boundaryDistance(clearStart, geometry) > 1e-8);
    return { connected, robotAccessible: navigable, minimumClearanceMeters: width,
      component: connected ? start.id : null, robotComponent: navigable ? clearStart.id : null };
  }

  const crossings = crossingLinks.map(({ shape, strip, center, ...crossing }) => ({
    ...crossing, geometry: write(shape), transition: write(strip), ...trace(crossing.ends.map(end => end.probe)),
  }));
  const pedestrianBridges = bridges.map(({ shape, centerline, road, roadIndex, side, width, spanMeters }, i) => ({
    id: i + 1, road, roadIndex, side, width, spanMeters, level: 'above-water',
    centerline, geometry: write(shape), ...trace(centerline),
  }));
  const parkRiverPaths = parkLinks.map(({ shape, centerline, parkIndex, width, spanMeters }, i) => ({
    id: i + 1, parkIndex, width, spanMeters, level: 'above-water', centerline, geometry: write(shape),
    ...trace(centerline),
  }));
  const parkEntrances = entrances.concat(crossings.flatMap(crossing => {
    const park = crossing.ends.find(end => end.kind === 'park-path');
    const sidewalk = crossing.ends.find(end => end.kind === 'pedestrian');
    return park && sidewalk ? [{ kind: 'crossing', crossingId: crossing.id, threshold: park.curb,
      centerline: [park.probe, park.curb, sidewalk.curb, sidewalk.probe],
      pathProbe: park.probe, sidewalkProbe: sidewalk.probe }] : [];
  })).map(({ transition, ...entrance }, i) => {
    const { pathProbe, sidewalkProbe, centerline } = entrance;
    const path = findPath(point(pathProbe));
    const status = trace(entrance.kind === 'crossing' ? centerline : [pathProbe, ...centerline]);
    const connected = Boolean(path && pedestrian.covers(point(sidewalkProbe)) && status.connected);
    const robotAccessible = connected && status.robotAccessible;
    if (path) {
      pathEntries[path.id - 1].connected ||= connected;
      pathEntries[path.id - 1].robotAccessible ||= robotAccessible;
    }
    return { id: i + 1, ...entrance, ...status, connected, robotAccessible, pathComponent: path?.id ?? null,
      ...(transition ? { transition: write(transition) } : {}) };
  });

  // A bank without a street entrance can now be reached through the park from the other bank.
  for (const [reachable, component] of [['connected', 'component'], ['robotAccessible', 'robotComponent']]) {
    const accessible = new Set(parkEntrances.filter(entrance => entrance[reachable]).map(entrance => entrance[component]));
    for (const link of parkRiverPaths) {
      if (!link[reachable] || !accessible.has(link[component])) continue;
      for (const endpoint of [link.centerline[0], link.centerline.at(-1)]) {
        const bank = findPath(point(endpoint));
        if (bank) pathEntries[bank.id - 1][reachable] = true;
      }
    }
  }

  // The largest clear component is only a reference for comparing seed layouts.
  const clearArea = clear.reduce((area, shape) => area + shape.getArea(), 0);
  return {
    robot: { ...robot, requiredClearanceMeters: 2 * radius },
    crossings, pedestrianBridges, parkRiverPaths, parkEntrances, parkPathComponents: pathEntries,
    connectivity: {
      rawComponents: raw.map((shape, i) => ({ id: i + 1, area: shape.getArea() })),
      robotComponents: clear.map((shape, i) => ({
        id: i + 1, area: shape.getArea(), source: findRaw(shape.getInteriorPoint())?.id ?? null,
        geometry: write(shape),
      })),
      traversableArea: traversable.getArea(), rawPathArea: paths.getArea(), robotCenterArea: clearArea,
      largestRobotComponentShare: clearArea ? clear[0].getArea() / clearArea : 0,
    },
    validation: {
      insufficientClearanceBridges: pedestrianBridges.filter(bridge => !bridge.robotAccessible).map(bridge => bridge.id),
      inaccessibleRiverParkPaths: parkRiverPaths.filter(path => !path.robotAccessible).map(path => path.id),
      disconnectedCrossings: crossings.filter(crossing => !crossing.connected).map(crossing => crossing.id),
      insufficientClearanceCrossings: crossings.filter(crossing => crossing.connected && !crossing.robotAccessible)
        .map(crossing => crossing.id),
      disconnectedParkEntrances: parkEntrances.filter(entrance => !entrance.connected).map(entrance => entrance.id),
      insufficientClearanceParkEntrances: parkEntrances.filter(entrance => entrance.connected && !entrance.robotAccessible)
        .map(entrance => entrance.id),
      inaccessibleParkPathComponents: pathEntries.filter(path => !path.connected).map(path => path.id),
      robotInaccessibleParkPathComponents: pathEntries.filter(path => !path.robotAccessible).map(path => path.id),
    },
  };
}
