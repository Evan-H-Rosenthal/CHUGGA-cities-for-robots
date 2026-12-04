import React from 'react';
import { commercialLabel } from './city/commercial.js';

const vertices = points => points.map(({ x, y }) => x.toFixed(3) + ',' + y.toFixed(3)).join(' ');

export function Districts({ districts }) {
  return (
    <g className="districts">
      {districts.map(({ id, polygon, use, program }) =>
        <polygon key={id} className={'district-' + use} points={vertices(polygon)}>
          <title>{commercialLabel(program) ?? (use === 'park' ? 'Park' : 'Residential')}</title>
        </polygon>)}
    </g>
  );
}

export function SiteFeatures({ features, surfaces }) {
  return (
    <g className="site-features">
      {features.filter(feature => ['parking', 'access'].includes(feature.kind) === surfaces)
        .map(({ kind, polygon, points, width }, i) =>
          polygon
            ? <polygon key={i} className={kind} points={vertices(polygon)} />
            : <polyline key={i} className={kind} points={vertices(points)} strokeWidth={width} />)}
    </g>
  );
}

const roadLegend = [
  ['highway', 'Highway'], ['arterial', 'Arterial'], ['collector', 'Collector'], ['local', 'Local'],
];
const landLegend = [
  ['residential', 'Residential'], ['commercial', 'Commercial'], ['park', 'Park'],
];
const siteLegend = [['building', 'Building'], ['parking', 'Parking'], ['walk', 'Pedestrian path']];

export function MapLegend({ mode, layout }) {
  const land = new Set(layout.districts.map(district => district.use));
  const roads = new Set(layout.roads.map(road => road.type ?? 'local'));
  const entries = [
    ...(land.size && mode !== 'hierarchy' ? landLegend.filter(([kind]) => land.has(kind)) : []),
    ...(layout.features.length && mode === 'combined' ? siteLegend : []),
    ...(mode !== 'land-use' ? roadLegend.filter(([kind]) => roads.has(kind)) : []),
  ];
  if (!entries.length) return null;

  return (
    <ul className="legend" aria-label="Map legend">
      {entries.map(([kind, label]) =>
        <li key={kind}><span className={'swatch swatch-' + kind} />{label}</li>)}
    </ul>
  );
}
