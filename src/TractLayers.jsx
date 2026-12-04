import React from 'react';
import { SiteFeatures } from './CityLayers.jsx';

const vertices = points => points.map(({ x, y }) => x + ',' + y).join(' ');

export function TractLand({ tracts, mode }) {
  if (mode === 'hierarchy') return null;
  return <g className={'tract-land tract-' + mode}>
    {tracts.map(tract => (
      <g key={tract.id}>
        <polygon className={'agent-' + tract.type} data-district={tract.district} points={vertices(tract.polygon)}>
          <title>{tract.type} tract {tract.id} · district {tract.district}</title>
        </polygon>
        {mode === 'tracts' && <text
          x={(tract.polygon[0].x + tract.polygon[2].x) / 2}
          y={(tract.polygon[0].y + tract.polygon[2].y) / 2}>D{tract.district} · T{tract.id}</text>}
        {(mode === 'lots' || mode === 'combined') && tract.lots.map((lot, i) =>
          <polygon key={i} className="tract-lot" points={vertices(lot.polygon)} />)}
        {mode === 'lots' && tract.blocks.map(block =>
          <polygon key={block.id} className="tract-block" points={vertices(block.polygon)} />)}
        {mode === 'combined' && <SiteFeatures features={tract.features} surfaces />}
      </g>
    ))}
  </g>;
}

export function TractRoads({ tracts, mode }) {
  if (mode === 'land-use' || mode === 'tracts') return null;
  return <g className="tract-network">
    {tracts.map(tract => <g key={tract.id}>
      {tract.roads.map(({ type, points, culDeSac }, i) => (
        <g key={i} className={'agent-' + type}>
          <polyline points={vertices(points)} strokeWidth={type === 'collector' ? 12 : 7} />
          {culDeSac && <circle cx={points.at(-1).x} cy={points.at(-1).y} r={5.8} />}
        </g>
      ))}
      {mode === 'combined' && <SiteFeatures features={tract.features} surfaces={false} />}
    </g>)}
  </g>;
}
