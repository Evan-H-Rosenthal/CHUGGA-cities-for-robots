import React, { useMemo } from 'react';
import { contains } from '../engine/geometry/urban-geometry.js';

function locator(geometry) {
  const polygons = geometry.type === 'MultiPolygon' ? geometry.coordinates : [geometry.coordinates];
  const rings = polygons.map(polygon => polygon.map(ring => ring.map(([x, y]) => ({ x, y }))));
  return at => rings.some(([shell, ...holes]) => contains(shell, at) && !holes.some(ring => contains(ring, at)));
}

export function ScaleReferences({ semantics }) {
  const references = useMemo(() => {
    const clear = semantics.connectivity.robotComponents[0]?.geometry;
    const isClear = clear && locator(clear);
    return semantics.metricRoads.references.map(car => {
      const [x, y] = car.at;
      const forward = [Math.cos(car.bearing), Math.sin(car.bearing)];
      const sideways = [-forward[1], forward[0]];
      let pair;
      if (isClear) {
        for (const distance of [4, 6, 8, 10, 13, 16]) {
          for (const side of [1, -1]) {
            const robot = { x: x + sideways[0] * distance * side, y: y + sideways[1] * distance * side };
            const pedestrian = { x: robot.x + forward[0] * 1.4, y: robot.y + forward[1] * 1.4 };
            if (isClear(robot) && isClear(pedestrian)) {
              pair = { robot, pedestrian };
              break;
            }
          }
          if (pair) break;
        }
      }
      return { car, pair };
    });
  }, [semantics]);
  const { width, length } = semantics.robot;
  return <g className="mg-scale-references" pointerEvents="none">
    {references.map(({ car, pair }, i) => <g key={i}>
      <g transform={`translate(${car.at.join(' ')}) rotate(${car.bearing * 180 / Math.PI})`}>
        <rect className="mg-reference-car" x="-2.3" y="-0.9" width="4.6" height="1.8" rx="0.3" />
        <rect className="mg-reference-window" x="-0.9" y="-0.72" width="1.9" height="1.44" rx="0.2" />
      </g>
      {pair && <>
        <circle className="mg-reference-person" cx={pair.pedestrian.x} cy={pair.pedestrian.y} r="0.275" />
        <g transform={`translate(${pair.robot.x} ${pair.robot.y}) rotate(${car.bearing * 180 / Math.PI})`}>
          <rect className="mg-reference-robot" x={-length / 2} y={-width / 2} width={length} height={width} rx="0.06" />
        </g>
      </>}
    </g>)}
  </g>;
}
