import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { distance, mix, point, sub } from '../engine/geometry/street-vectors.js';
import { Districts, SiteFeatures } from './CityLayers.jsx';
import { roadTypes } from '../engine/roads/street-hierarchy.js';

const PADDING = 20;
function zoomAround(view, anchor, factor, maxZoom, destination = anchor) {
  const zoom = Math.min(maxZoom, Math.max(0.25, view.zoom * factor));
  const ratio = zoom / view.zoom;
  return {
    x: destination.x - (anchor.x - view.x) * ratio,
    y: destination.y - (anchor.y - view.y) * ratio,
    zoom,
  };
}

function localPoint(svg, event) {
  return new DOMPoint(event.clientX, event.clientY).matrixTransform(svg.getScreenCTM().inverse());
}

export function MapViewport({ width, height, mode, baseline, children, onSelect, maxZoom = 18, metricScale = false }) {
  const clipId = useId();
  const viewport = useRef(null);
  const pointers = useRef(new Map());
  const clickOrigin = useRef(null);
  const [dragging, setDragging] = useState(false);
  const [view, setView] = useState({ x: 0, y: 0, zoom: 1 });
  const targetMeters = width * 0.14 / view.zoom;
  const magnitude = 10 ** Math.floor(Math.log10(targetMeters));
  const barMeters = [5, 2, 1].find(value => value * magnitude <= targetMeters) * magnitude;
  const barLength = barMeters * view.zoom;

  useEffect(() => {
    const svg = viewport.current;
    function wheel(event) {
      event.preventDefault();
      const anchor = localPoint(svg, event);
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? svg.clientHeight : 1;
      const factor = Math.exp(-Math.max(-500, Math.min(500, event.deltaY * unit)) * 0.002);
      setView(current => zoomAround(current, anchor, factor, maxZoom));
    }
    svg.addEventListener('wheel', wheel, { passive: false });
    return () => svg.removeEventListener('wheel', wheel);
  }, [maxZoom]);

  function start(event) {
    if (event.button !== 0 || pointers.current.size >= 2) return;
    const svg = event.currentTarget;
    clickOrigin.current = pointers.current.size ? null : point(event.clientX, event.clientY);
    svg.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, localPoint(svg, event));
    setDragging(true);
  }

  function move(event) {
    const previous = pointers.current.get(event.pointerId);
    if (!previous) return;
    if (clickOrigin.current && distance(clickOrigin.current, point(event.clientX, event.clientY)) > 5) {
      clickOrigin.current = null;
    }
    const next = localPoint(event.currentTarget, event);
    pointers.current.set(event.pointerId, next);
    const other = [...pointers.current.entries()].find(([id]) => id !== event.pointerId)?.[1];
    if (other && distance(previous, other) > 0) {
      const anchor = mix(previous, other, 0.5);
      const destination = mix(next, other, 0.5);
      const factor = distance(next, other) / distance(previous, other);
      setView(current => zoomAround(current, anchor, factor, maxZoom, destination));
    } else {
      const delta = sub(next, previous);
      setView(current => ({ ...current, x: current.x + delta.x, y: current.y + delta.y }));
    }
  }

  function end(event) {
    pointers.current.delete(event.pointerId);
    setDragging(pointers.current.size > 0);
  }

  function keyDown(event) {
    const offsets = {
      ArrowLeft: point(25, 0), ArrowRight: point(-25, 0),
      ArrowUp: point(0, 25), ArrowDown: point(0, -25),
    };
    if (Object.hasOwn(offsets, event.key)) {
      event.preventDefault();
      const { x, y } = offsets[event.key];
      setView(current => ({ ...current, x: current.x + x, y: current.y + y }));
    } else if (['+', '=', '-'].includes(event.key)) {
      event.preventDefault();
      setView(current => zoomAround(current, point(width / 2, height / 2), event.key === '-' ? 0.8 : 1.25, maxZoom));
    }
  }

  return (
    <svg
      ref={viewport}
      className={['viewport', dragging && 'dragging', !baseline && 'city-map', mode].filter(Boolean).join(' ')}
      viewBox={[-PADDING, -PADDING, width + 2 * PADDING, height + 2 * PADDING].join(' ')}
      tabIndex={0}
      aria-label={'Map, ' + width + ' by ' + height + ' meters. Use arrow keys to pan and plus or minus to zoom.'}
      onKeyDown={keyDown}
      onClick={onSelect && (event => {
        if (!clickOrigin.current || distance(clickOrigin.current, point(event.clientX, event.clientY)) > 5) return;
        const p = localPoint(event.currentTarget, event);
        onSelect(point((p.x - view.x) / view.zoom, (p.y - view.y) / view.zoom));
      })}
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
    >
      <defs>
        <clipPath id={clipId}><rect width={width} height={height} /></clipPath>
      </defs>
      <g transform={`translate(${view.x} ${view.y}) scale(${view.zoom})`}>
        <rect className="map" width={width} height={height} clipPath={'url(#' + clipId + ')'} />
        <g clipPath={'url(#' + clipId + ')'}>
          {children}
        </g>
      </g>
      {metricScale && <g transform={`translate(6 ${height - 12})`} className="mg-metric-scale" pointerEvents="none">
        <rect x="-3" y="-14" width={barLength + 6} height="20" rx="1" fill="#f7f7f3" fillOpacity="0.9" />
        <path d={`M0 2V-3H${barLength}V2M${barLength / 2} -3V1`} fill="none" stroke="#242b2c" strokeWidth="1.2" />
        <text x={barLength / 2} y="-6" fontSize="9" textAnchor="middle" fill="#242b2c">{barMeters} m</text>
      </g>}
    </svg>
  );
}

export default function StreetViewport({ layout, mode, baseline }) {
  const { roads, districts, features, size } = layout;
  const layers = useMemo(() => {
    const groups = Object.fromEntries(Object.keys(roadTypes).map(type => [type, { paths: [], bulbs: [] }]));
    for (const street of roads) {
      const road = Array.isArray(street) ? { type: 'local', points: street } : street;
      const group = groups[road.type];
      group.paths.push(road.points.map(({ x, y }, i) =>
        (i ? 'L' : 'M') + x.toFixed(3) + ' ' + y.toFixed(3)).join(' '));
      if (road.culDeSac) group.bulbs.push(road.points.at(-1));
    }

    // Paint each layer across all road types so pavement opens up the junctions.
    return ['sidewalks', 'road-edge', 'lanes'].flatMap(layer =>
      Object.entries(roadTypes).flatMap(([type, { width, sidewalk }]) => {
        const { paths, bulbs } = groups[type];
        if (!paths.length || (layer === 'sidewalks' && !sidewalk)) return [];
        const strokeWidth = {
          sidewalks: width + 2 * sidewalk,
          'road-edge': width,
          lanes: width - 1.5,
        }[layer];
        return (
          <g key={layer + type} className={layer} data-road-type={type}>
            <path d={paths.join(' ')} strokeWidth={strokeWidth} />
            {bulbs.map(({ x, y }, i) =>
              <circle key={i} cx={x} cy={y} r={strokeWidth / 2 + 2.5} />)}
          </g>
        );
      }));
  }, [roads]);

  return (
    <MapViewport width={size} height={size} mode={mode} baseline={baseline}>
      {mode !== 'hierarchy' && <Districts districts={districts} />}
      {mode === 'combined' && <SiteFeatures features={features} surfaces />}
      {mode !== 'land-use' && layers}
      {mode === 'combined' && <SiteFeatures features={features} surfaces={false} />}
    </MapViewport>
  );
}
