import React, { useId } from 'react';

export function polygonPath(points) {
  return points.length ? 'M' + points.map(({ x, y }) => x + ' ' + y).join('L') + 'Z' : '';
}

// SVG centers strokes on their paths. Clipping keeps the visible outline inside the polygon and out of its holes.
export function Footprint({ d, children, className, ...props }) {
  const clipId = useId();
  return <>
    <clipPath id={clipId}><path d={d} clipRule="evenodd" /></clipPath>
    <path {...props} className={'footprint ' + className} d={d} fillRule="evenodd" clipPath={'url(#' + clipId + ')'}>{children}</path>
  </>;
}
