import React, { useMemo } from 'react';
import { groupSignalAnomalies } from '../engine/roads/signal-markers.js';

const colors = ['#5ee4f4', '#ffd867', '#aef292', '#ffb3d0', '#cbbdff', '#ffab76'];
const compass = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'];
const path = points => 'M' + points.map(([x, y]) => x.toFixed(3) + ' ' + y.toFixed(3)).join('L');
const name = approach => approach.id + ' · ' + compass[(Math.round(approach.bearing / (Math.PI / 4)) + 8) % 8] + ' · ' + approach.kind;
const add = (a, b, amount) => [a[0] + b[0] * amount, a[1] + b[1] * amount];

function arrow(at, direction, turns) {
  const normal = [-direction[1], direction[0]];
  const world = ([x, y]) => add(add(at, direction, x), normal, y);
  const shaft = path([[-0.95, 0], [0, 0]].map(world));
  const branches = {
    through: [[0, 0], [0.95, 0]],
    left: [[0, 0], [0.32, 0], [0.7, -0.67]],
    right: [[0, 0], [0.32, 0], [0.7, 0.67]],
  };
  return shaft + [...new Set(turns)].map(turn => {
    const branch = branches[turn];
    const tip = branch.at(-1), back = branch.at(-2);
    const length = Math.hypot(tip[0] - back[0], tip[1] - back[1]);
    const forward = [(tip[0] - back[0]) / length, (tip[1] - back[1]) / length];
    const base = add(tip, forward, -0.35);
    const side = [-forward[1], forward[0]];
    return path(branch.map(world)) + path([add(base, side, 0.26), tip, add(base, side, -0.26)].map(world));
  }).join('');
}

export function IntersectionTrafficOverlay({ junctions, selection, plan }) {
  const groups=useMemo(()=>groupSignalAnomalies(plan),[plan]);
  const selectedAnomalies=(plan?.anomalies??[]).filter(a=>selection?.anomalyIds?.includes(a.id));
  const layers = useMemo(() => {
    let arms = '', heads = '', bars = '', arrows = '';
    const unresolved = [];
    for (const junction of junctions) {
      for (const signal of junction.signals) {
        if (!signal.arm) {
          unresolved.push(signal.pole);
          continue;
        }
        arms += path(signal.arm);
        for (const head of signal.heads) heads += path([head.at, add(head.at, head.facing, 0.48)]);
      }
      const byLane = new Map();
      for (const move of junction.movements) {
        if (move.status !== 'candidate') continue;
        if (!byLane.has(move.fromLaneId)) byLane.set(move.fromLaneId, []);
        byLane.get(move.fromLaneId).push(move.turn);
      }
      for (const approach of junction.approaches) {
        if (!approach.stopLine) continue;
        bars += path(approach.stopLine);
        const toward = approach.arrowOutward.map(value => -value);
        for (const lane of approach.incoming) {
          const turns = byLane.get(lane.id);
          if (turns?.length) arrows += arrow(lane.arrowAt, toward, turns);
        }
      }
    }
    return { arms, heads, bars, arrows, unresolved };
  }, [junctions]);

  const junction = junctions.find(item => item.id === selection?.junctionId);
  const focused = junction?.signals.find(signal => signal.poleId === selection.poleId);
  const laneIds = new Set(junction?.approaches.filter(approach => !focused || approach.id === focused.approachId)
    .flatMap(approach => approach.incoming.map(lane => lane.id)));
  const movements = junction?.movements.filter(move => laneIds.has(move.fromLaneId)) ?? [];
  return <g className="mg-traffic-overlay">
    <path className="mg-traffic-mark" d={layers.bars + layers.arrows} />
    <path className="mg-traffic-arm" d={layers.arms} />
    <path className="mg-traffic-head" d={layers.heads} />
    {layers.unresolved.map(([x, y], i) => <circle key={i} className="mg-traffic-unresolved" cx={x} cy={y} r="0.65" />)}
    {plan?.pedestrianHeads.map(head => (
      <g key={head.crossingId+':'+head.endIndex+':'+head.targetEndIndex} stroke="#27e496" strokeWidth=".14">
        <title>Crossing {head.crossingId} end {head.endIndex} / pole {head.poleId} / faces {head.target.join(', ')}</title>
        <path d={path([head.at,add(head.at,head.facing,.86)])} />
        <circle cx={head.at[0]} cy={head.at[1]} r=".22" fill="#134331" />
        {(selection?.headKey ? selection.headKey===[head.crossingId,head.endIndex,head.targetEndIndex].join(':') : selection?.poleId===head.poleId) && <path d={path([head.at,head.target])} strokeDasharray=".4 .25" />}
      </g>
    ))}
    {groups.map(({at,ids})=><circle key={ids[0]} cx={at[0]} cy={at[1]} r=".65" fill="#e940dc" stroke="#fff" strokeWidth=".08">
      <title>{plan.anomalies.filter(a=>ids.includes(a.id)).map(a=>a.reason).join(' / ')}</title>
    </circle>)}
    {selectedAnomalies.map(a=><g key={a.id} stroke="#ff70eb" strokeWidth=".25" fill="none" strokeDasharray=".5 .25">
      {(a.context?.lanePaths??[]).map(l=><path key={l.id} d={path([l.from,l.to])}/>)}
      {a.context?.curb && <circle cx={a.context.curb[0]} cy={a.context.curb[1]} r=".8"/>}
      {a.context?.curb && a.context?.waiting && <path d={path([a.context.curb,a.context.waiting])}/>}
      {a.context?.waiting && a.context?.target && <path d={path([a.context.waiting,a.context.target])}/>}
      {a.at && <circle cx={a.at[0]} cy={a.at[1]} r="1"/>}
    </g>)}
    {plan?.posts.filter(p=>p.status==='anomalous').map(p=>
      <circle key={'anomalous-'+p.poleId} cx={p.pole[0]} cy={p.pole[1]} r=".65" fill="#e940dc">
        <title>Anomalous pole {p.poleId}</title>
      </circle>)}
    {junction && <>
      <circle className="mg-traffic-focus" cx={junction.at[0]} cy={junction.at[1]} r="1.1" />
      {movements.map(move => <path key={move.fromLaneId + '/' + move.toLaneId}
        className={'mg-traffic-move' + (move.status === 'review' ? ' mg-traffic-review' : '')} d={path(move.path)} />)}
      {junction.approaches.map((approach, i) => (
        <g key={approach.id} style={{ '--approach-color': colors[i % colors.length] }}>
          {approach.incoming.filter(lane => laneIds.has(lane.id)).map(lane => (
            <path key={lane.id} className="mg-traffic-lane" d={path([lane.arrowAt, lane.at])} />
          ))}
          {junction.signals.filter(signal => signal.approachId === approach.id && (!focused || signal === focused))
            .map(signal => <g key={signal.poleId}>
              <path className="mg-traffic-selected-arm" d={path(signal.arm)} />
              {signal.heads.map(head => (
                <path key={head.index} className="mg-traffic-selected-head" d={path([head.at, add(head.at, head.facing, 0.65)])} />
              ))}
            </g>)}
        </g>
      ))}
      {focused && <circle className="mg-traffic-focus" cx={focused.pole[0]} cy={focused.pole[1]} r="0.72" />}
    </>}
  </g>;
}

const reasons = {
  'short-approach': 'short approach',
  'sharp-turn': 'sharp turn',
  'outside-carriageway': 'leaves paved travel lanes',
};

export function TrafficInspector({ junctions, selection, plan, onSelect }) {
  const junction = junctions.find(item => item.id === selection?.junctionId);
  const focused = junction?.signals.find(signal => signal.poleId === selection.poleId);
  const target = junction?.approaches.find(approach => approach.id === focused?.approachId);
  const review = junction?.movements.filter(move => move.status === 'review' &&
    (!focused || target?.incoming.some(lane => lane.id === move.fromLaneId))) ?? [];
  const describe = a => {
    const c=a.context??{};
    return [plan?.stage??'unknown stage',c.junctionId!=null?'Junction '+c.junctionId:'Isolated crossing',
      a.reason,c.approachId&&'approach '+c.approachId,
      c.laneIds?.length&&'lanes '+c.laneIds.join(', '),
      a.crossingId!=null&&'crossing '+a.crossingId+(a.endIndex!=null?' end '+a.endIndex:'')+(a.targetEndIndex!=null?' to end '+a.targetEndIndex:''),
      a.detail,
      ...(c.lanePaths??[]).map(l=>l.id+' '+(l.installed?'installed':'missing')),
      c.installed?'installed support':'missing support'].filter(Boolean).join(' · ');
  };
  const selected=(plan?.anomalies??[]).filter(a=>selection?.anomalyIds?.includes(a.id));
  return <section className="agent-settings" aria-label="Traffic layout">
    <div className="agent-metrics">
      <span>Click a junction or signal pole</span>
      <span className="mg-traffic-key-arm">Signal arms and facing</span>
      <span className="mg-traffic-key-turn">Proposed stops and turns</span>
      <span className="mg-traffic-key-review">Needs review</span>
    </div>
    {plan && <div className="agent-metrics">
      {plan.diagnostics.length>0 && <details>
        <summary>Anomalous pole sites</summary>
        {plan.anomalies.map(a=><div key={a.id}><button type="button" onClick={()=>onSelect?.({anomalyIds:[a.id],junctionId:a.context?.junctionId})}>
          {describe(a)}
        </button></div>)}
      </details>}
      {selected.map(a=><div key={a.id}><strong>{describe(a)}</strong></div>)}
      <span style={{color:"#e940dc"}}>Magenta marks anomalous poles and unbuilt pole sites.</span>
      <span>{plan.coverage?.complete ? "Coverage complete" : "Placement review required"} / {plan.stage} / {plan.posts.length} posts / {plan.coverage?.assignedDirections ?? plan.pedestrianHeads.length}/{plan.coverage?.requiredDirections ?? plan.pedestrianHeads.length} pedestrian directions / {plan.diagnostics.length} unresolved</span>
      {plan.pedestrianHeads.filter(h=>h.poleId===selection?.poleId).map(h=>
        <button type="button" key={h.crossingId+':'+h.endIndex+':'+h.targetEndIndex} onClick={()=>onSelect?.({poleId:h.poleId,headKey:[h.crossingId,h.endIndex,h.targetEndIndex].join(':')})}>Crossing {h.crossingId}, end {h.endIndex} to {h.targetEndIndex ?? h.target.map(v=>v.toFixed(2)).join(', ')}</button>)}
    </div>}
    {junction && <div className="agent-metrics">
      <strong>Junction {junction.id} · {junction.approaches.length} approaches</strong>
      {focused && <span>Pole {focused.poleId} · {target
        ? focused.placement + ' · faces ' + name(target) + ' · incoming lanes ' +
          focused.heads.flatMap(head => head.laneIds).map(id => target.incoming.find(lane => lane.id === id).index).join(', ')
        : 'no suitable perpendicular arm found'}</span>}
      {!focused && <span>{new Set(junction.signals.map(signal => signal.approachId).filter(Boolean)).size}/{plan ? junction.approaches.filter(a=>a.incoming.length).length : junction.approaches.length} approaches served</span>}
      {review.length > 0 && <span>{review.length} turns to review · {[...new Set(review.map(move => reasons[move.reason]))].join(', ')}</span>}
    </div>}
  </section>;
}
