import React, { useEffect, useRef, useState } from 'react';
import { MapViewport } from './StreetViewport.jsx';
import { createSimulation } from './city/agents/index.js';
import { defaultSettings, MAX_WORLD, MIN_WORLD, profiles } from './city/agents/config.js';

const names = { residential: 'Residential', commercial: 'Commercial', industrial: 'Industrial', park: 'Parks', road: 'Road', water: 'Water' };
const settingsNames = ['Residential', 'Commercial', 'Industrial', 'Parks'];
const roadNames = { arterial: 'Primary road', local: 'Tertiary road' };
const ageNames = ['0–9', '10–29', '30–74', '75+ ticks old'];
const densityNames = ['<1', '1–<2', '2–<3.5', '3.5–<5', '5+ people per patch'];

function paths(layer, classPrefix, labels = {}) {
  return Object.entries(layer).map(([key, d]) =>
    <path key={key} className={classPrefix + key} d={d}><title>{labels[key] ?? key}</title></path>);
}

function AgentMap({ snapshot, mode, activity }) {
  const { width, height, layers, borders, agents } = snapshot;
  return (
    <MapViewport key={width + 'x' + height} width={width} height={height} mode={'agent-map ' + mode}>
      <g className="agent-cells">
        {paths(layers.terrain, 'agent-', names)}
        {(mode === 'combined' || mode === 'land-use') && paths(layers.uses, 'agent-', names)}
        {(mode === 'combined' || mode === 'hierarchy' || mode === 'density') && paths(layers.roads, 'agent-', roadNames)}
        {mode === 'progress' && paths(layers.age, 'age-', ageNames)}
        {mode === 'density' && paths(layers.density, 'density-', densityNames)}
        {mode !== 'hierarchy' && <path className="agent-parcel-edges" d={borders} />}
        {activity && paths(layers.recent, 'agent-', { new: 'Changed this tick' })}
      </g>
      {activity && (
        <g className="agent-markers">
          {agents.map(agent => (
            <circle key={agent.id} className={'agent-' + agent.type + (agent.committed ? ' committed' : '')}
              cx={agent.x} cy={agent.y} r={agent.committed ? 9 : 5}>
              <title>{agent.role} {agent.id} · {agent.status}</title>
            </circle>
          ))}
        </g>
      )}
    </MapViewport>
  );
}

function Setup({ draft, update }) {
  return (
    <details className="agent-settings">
      <summary>Simulation settings</summary>
      <div className="agent-fields">
        <label>Profile
          <select value={draft.profile} onChange={event => {
            const profile = event.target.value;
            update({ ...draft, profile, density: profiles[profile].density, preferences: profiles[profile].preferences });
          }}>
            {Object.entries(profiles).map(([id, { label }]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        {['width', 'height'].map(key => (
          <label key={key}>{key === 'width' ? 'Width (m)' : 'Height (m)'}
            <input type="number" min={MIN_WORLD} max={MAX_WORLD} value={draft[key]}
              onChange={event => update({ ...draft, [key]: event.target.value === '' ? '' : Number(event.target.value) })} />
          </label>
        ))}
        <label>Development density (%)
          <input type="number" min="40" max="200" value={draft.density}
            onChange={event => update({ ...draft, density: event.target.value === '' ? '' : Number(event.target.value) })} />
        </label>
        <fieldset>
          <legend>Land-use preferences</legend>
          {settingsNames.map((name, i) => (
            <label key={name}>{name}
              <input type="number" min="0" max="100" value={draft.preferences[i]}
                onChange={event => {
                  const preferences = [...draft.preferences];
                  preferences[i] = event.target.value === '' ? '' : Number(event.target.value);
                  update({ ...draft, preferences });
                }} />
            </label>
          ))}
        </fieldset>
      </div>
      <small>Changes apply on reset. Preferences are relative weights, except parks, which have a separate public-service target.</small>
    </details>
  );
}

function Status({ snapshot, activity, mode }) {
  const latest = {};
  for (const event of snapshot.events) latest[event.action] = (latest[event.action] ?? 0) + 1;
  const { road, water, ...uses } = snapshot.areas;
  const dry = snapshot.width * snapshot.height - water;
  const percent = area => (100 * area / dry).toFixed(1) + '%';
  const developed = Object.values(uses).reduce((sum, value) => sum + value, road);
  const palette = mode === 'progress' ? ageNames.map((label, i) => ['age-' + i, label])
    : mode === 'density' ? densityNames.map((label, i) => ['density-' + i, label])
      : mode === 'hierarchy' ? Object.entries(roadNames).map(([key, value]) => ['agent-' + key, value])
        : [];
  return (
    <footer className="agent-status">
      <div className="agent-metrics">
        <span>Tick <output>{snapshot.tick}</output></span>
        <span>Seed <output>{snapshot.seed}</output></span>
        <span>{snapshot.width} × {snapshot.height} m</span>
        <span>{snapshot.parcels} parcels</span>
        <span>{snapshot.population.toLocaleString()} simulated population</span>
        <span>{percent(developed)} of dry land developed</span>
      </div>
      <div className="agent-metrics">
        {Object.entries(uses).map(([key, area]) =>
          <span key={key}><i className={'agent-key agent-' + key} />{names[key]} {percent(area)}</span>)}
        <span>Roads {percent(road)}</span>
        {activity && <span>{Object.entries(latest).map(([action, count]) => count + ' ' + action.toLowerCase()).join(' · ') || 'No commits this tick'}</span>}
      </div>
      {!!palette.length && <div className="agent-metrics">{palette.map(([key, label]) =>
        <span key={key}><i className={'agent-key ' + key} />{label}</span>)}</div>}
    </footer>
  );
}

export default function AgentExperiment({ seed, initialSeed, mode, setMode }) {
  const engine = useRef(null);
  if (!engine.current) engine.current = createSimulation(initialSeed, defaultSettings);
  const [snapshot, setSnapshot] = useState(() => engine.current.snapshot());
  const [draft, setDraft] = useState(defaultSettings);
  const [playing, setPlaying] = useState(false);
  const [activity, setActivity] = useState(true);

  function step() {
    engine.current.step();
    setSnapshot(engine.current.snapshot());
  }

  useEffect(() => {
    if (!playing) return undefined;
    const timer = window.setInterval(step, 145);
    return () => window.clearInterval(timer);
  }, [playing]);

  function reset() {
    setPlaying(false);
    engine.current = createSimulation(seed.trim() ? seed : snapshot.seed, draft);
    const next = engine.current.snapshot();
    setSnapshot(next);
    setDraft(next.config);
  }

  return (
    <section className="agent-experiment">
      <div className="agent-panel">
        <div className="agent-toolbar">
          <button type="button" onClick={() => setPlaying(true)} disabled={playing}>Play</button>
          <button type="button" onClick={() => setPlaying(false)} disabled={!playing}>Pause</button>
          <button type="button" onClick={step} disabled={playing}>Step</button>
          <button type="button" onClick={reset}>Reset</button>
          <label className="activity-control">
            <input type="checkbox" checked={activity} onChange={event => setActivity(event.target.checked)} />
            Developer activity
          </label>
          <label className="agent-view">View
            <select value={mode} onChange={event => setMode(event.target.value)}>
              <option value="combined">Combined layout</option>
              <option value="land-use">Land use</option>
              <option value="hierarchy">Road hierarchy</option>
              <option value="progress">Development age</option>
              <option value="density">Development density</option>
            </select>
          </label>
        </div>
        <Setup draft={draft} update={setDraft} />
      </div>
      <AgentMap snapshot={snapshot} mode={mode} activity={activity} />
      <Status snapshot={snapshot} mode={mode} activity={activity} />
    </section>
  );
}
