import React, { useEffect, useRef, useState } from 'react';
import { Footprint } from '../../src/viewer/Footprint.jsx';
import { MapViewport } from '../../src/viewer/StreetViewport.jsx';
import { defaultSettings, MAX_WORLD, MIN_WORLD, PATCH, profiles } from './config.js';

import { tractDefaults, tractExperiment, tractFields } from './tracts.js';
import { TractLand, TractRoads } from './TractLayers.jsx';

const names = { residential: 'Residential', commercial: 'Commercial', industrial: 'Industrial', park: 'Parks', road: 'Road', water: 'Water' };
const settingsNames = ['Residential', 'Commercial', 'Industrial', 'Parks'];
const roadNames = { arterial: 'Primary road', local: 'Tertiary road' };
const ageNames = ['0–9', '10–29', '30–74', '75+ ticks old'];
const densityNames = ['<1', '1–<2', '2–<3.5', '3.5–<5', '5+ people per patch'];
const reasons = { parcelConstraints: 'parcel constraints', profitability: 'profitability', roadDensity: 'road density', roadRoute: 'road route' };

function paths(layer, classPrefix, labels = {}) {
  return Object.entries(layer).map(([key, d]) =>
    <path key={key} className={classPrefix + key} d={d}><title>{labels[key] ?? key}</title></path>);
}

function VectorRoads({ vector, mode, activity, tracts }) {
  if (mode === 'land-use' || mode === 'tracts') return null;
  return (
    <g className="vector-network">
      {mode !== 'progress' && Object.entries(vector.pads).map(([type, d]) =>
        <path key={type} className={'junction-pad agent-' + type} d={d} />)}
      {mode === 'combined' && vector.access.map(({ id, d }) =>
        <path key={id} className="parcel-access" d={d} />)}
      {vector.roads.map((road, i) => {
        const ink = mode === 'progress' ? 'age-' + road.age : 'agent-' + road.type;
        return <path key={i} className={ink + (activity && road.recent ? ' recent-road' : '')}
          strokeWidth={road.type === 'arterial' ? (tracts ? 17 : 10.5) : tracts ? 12 : 7} d={road.d} />;
      })}
    </g>
  );
}

function AgentMap({ snapshot, mode, activity, parcel, select }) {
  const { width, height, layers, borders, agents, vector, tracts } = snapshot;
  return (
    <MapViewport key={width + 'x' + height} width={width} height={height} mode={'agent-map ' + mode} onSelect={select}>
      <g className="agent-cells" fillRule="evenodd">
        {paths(layers.terrain, 'agent-', names)}
        {(mode === 'combined' || mode === 'land-use') && paths(layers.uses, 'agent-', names)}
        {!vector && (mode === 'combined' || mode === 'hierarchy' || mode === 'density') && paths(layers.roads, 'agent-', roadNames)}
        {mode === 'progress' && paths(layers.age, 'age-', ageNames)}
        {mode === 'density' && paths(layers.density, 'density-', densityNames)}
        {mode !== 'hierarchy' && <Footprint className="agent-parcel-edges" d={borders} />}
        {activity && paths(layers.recent, 'agent-', { new: 'Changed this tick' })}
      </g>
      {tracts && <TractLand tracts={tracts} mode={mode} />}
      {vector && <VectorRoads vector={vector} mode={mode} activity={activity} tracts={tracts} />}
      {tracts && <TractRoads tracts={tracts} mode={mode} />}
      {parcel && <Footprint className="selected-parcel" d={parcel.outline} />}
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

function Setup({ draft, update, isTract }) {
  return (
    <details className="agent-settings">
      <summary>Simulation settings</summary>
      <div className="agent-fields">
        {!isTract && <label>Profile
          <select value={draft.profile} onChange={event => {
            const profile = event.target.value;
            update({ ...draft, profile, density: profiles[profile].density, preferences: profiles[profile].preferences });
          }}>
            {Object.entries(profiles).map(([id, { label }]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>}
        {['width', 'height'].map(key => (
          <label key={key}>{key === 'width' ? 'World width (m)' : 'World height (m)'}
            <input type="number" min={MIN_WORLD} max={MAX_WORLD} value={draft[key]}
              onChange={event => update({ ...draft, [key]: event.target.value === '' ? '' : Number(event.target.value) })} />
          </label>
        ))}
        <label>Development density (%)
          <input type="number" min="40" max="200" value={draft.density}
            onChange={event => update({ ...draft, density: event.target.value === '' ? '' : Number(event.target.value) })} />
        </label>
        {isTract && tractFields.map(([key, label, min, max]) => (
          <label key={key}>{label}
            <input type="number" min={min} max={max} value={draft[key]}
              onChange={event => update({ ...draft, [key]: event.target.value === '' ? '' : Number(event.target.value) })} />
          </label>
        ))}
        <fieldset>
          <legend>Land-use preferences</legend>
          {settingsNames.map((name, i) => (!isTract || i !== 2) && (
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
      <small>Apply settings with Reset. Enter {MIN_WORLD}–{MAX_WORLD.toLocaleString()} m for each dimension. A patch is {PATCH} m on a side. Boundary patches are clipped to the chosen dimensions.</small>
    </details>
  );
}

function ParcelDetails({ parcel, clear }) {
  return (
    <aside className="parcel-inspector" aria-label="Parcel inspection">
      <header><strong>{parcel.tract ? parcel.block ? 'Lot ' : 'Tract ' : 'Parcel '}{parcel.id}</strong><button type="button" onClick={clear}>Close</button></header>
      <dl>
        <dt>Land use</dt><dd>{names[parcel.use]}</dd>
        <dt>Physical area</dt><dd>{parcel.area.toLocaleString(undefined, { maximumFractionDigits: 1 })} m²</dd>
        {parcel.tract ? <>
          <dt>District / tract</dt><dd>{parcel.district} / {parcel.tract}</dd>
          {parcel.block && <><dt>Block / access</dt><dd>{parcel.block} / Local street</dd></>}
          {parcel.program && <><dt>Program</dt><dd>{parcel.program}</dd></>}
        </> : <><dt>Population</dt><dd>{parcel.population}</dd></>}
        <dt>Development age</dt><dd>{parcel.age} ticks (since tick {parcel.born})</dd>
      </dl>
      {parcel.patches && <details>
        <summary>{parcel.patches.length} constituent patches</summary>
        <p>Column, row (starting at 1)</p>
        <p>{parcel.patches.map(({ column, row }) => '(' + column + ', ' + row + ')').join(' · ')}</p>
      </details>}
    </aside>
  );
}

function Status({ state, frameTick, activity, mode }) {
  const { snapshot, phase, rate, target } = state;
  if (!snapshot) return null;
  const latest = {};
  for (const event of snapshot.events) latest[event.action] = (latest[event.action] ?? 0) + 1;
  const { road, water, ...uses } = snapshot.areas;
  const dry = snapshot.width * snapshot.height - water;
  const percent = area => (100 * area / dry).toFixed(1) + '%';
  const developed = Object.values(uses).reduce((sum, value) => sum + value, road);
  const rejected = Object.values(snapshot.diagnostics.rejected).reduce((sum, count) => sum + count, 0);
  const palette = mode === 'progress' ? ageNames.map((label, i) => ['age-' + i, label])
    : mode === 'density' ? densityNames.map((label, i) => ['density-' + i, label])
      : mode === 'hierarchy' || mode === 'combined'
        ? Object.entries(snapshot.tractStats ? { arterial: 'Arterial', collector: 'Collector', local: 'Local' } : roadNames).map(([key, value]) => ['agent-' + key, value]) : [];
  return (
    <footer className="agent-status">
      <div className="agent-metrics">
        <span>Tick <output>{snapshot.tick.toLocaleString()}</output>{phase === 'fast' && ' / ' + target.toLocaleString()}</span>
        <span>{rate.toFixed(1)} ticks/s</span>
        {phase === 'fast' && <span>Map held at tick {frameTick.toLocaleString()}</span>}
        <span>Seed {snapshot.seed}</span>
        <span>{snapshot.width.toLocaleString()} × {snapshot.height.toLocaleString()} m</span>
        <span>{snapshot.columns} × {snapshot.rows} patches</span>
        {snapshot.tractStats ? (
          <span>{snapshot.tractStats.districts} districts · {snapshot.tractStats.count} tracts · {snapshot.tractStats.blocks} blocks · {snapshot.tractStats.lots} lots · {snapshot.areas.residential ? (100 * snapshot.tractStats.lotArea / snapshot.areas.residential).toFixed(0) : 0}% residential tract area in lots</span>
        ) : <>
          <span>{snapshot.parcels} parcels</span>
          <span>{snapshot.population.toLocaleString()} simulated population</span>
        </>}
        <span>{percent(developed)} of dry land developed</span>
      </div>
      <div className="agent-metrics">
        <span>{snapshot.diagnostics.developments.toLocaleString()} property developments</span>
        <span>{snapshot.diagnostics.roadCommits.toLocaleString()} road commits</span>
        <details>
          <summary>{rejected.toLocaleString()} rejected proposals</summary>
          {Object.entries(snapshot.diagnostics.rejected).map(([key, count]) =>
            <div key={key}>{count.toLocaleString()} {reasons[key]}</div>)}
          <div>{snapshot.diagnostics.noSite.toLocaleString()} property turns without a candidate</div>
        </details>
        {activity && <span>{Object.entries(latest).map(([action, count]) => count + ' ' + action.toLowerCase()).join(' · ') || 'No commits this tick'}</span>}
      </div>
      <div className="agent-metrics">
        {Object.entries(uses).map(([key, area]) =>
          <span key={key}><i className={'agent-key agent-' + key} />{names[key]} {percent(area)}</span>)}
        <span>Roads {percent(road)}</span>
        {palette.map(([key, label]) => <span key={key}><i className={'agent-key ' + key} />{label}</span>)}
      </div>
    </footer>
  );
}

const initialStatus = { snapshot: null, phase: 'paused', rate: 0, target: 0 };

export default function AgentExperiment({ seed, initialSeed, randomSeed, experiment, mode, setMode }) {
  const isTract = experiment === tractExperiment.id;
  const defaults = isTract ? { ...defaultSettings, ...tractDefaults, profile: 'suburban', density: 82, preferences: [74, 10, 0, 11] } : defaultSettings;
  const worker = useRef(null);
  const runId = useRef(0);
  const [snapshot, setSnapshot] = useState(null);
  const [status, setStatus] = useState(initialStatus);
  const [parcel, setParcel] = useState(null);
  const [draft, setDraft] = useState(defaults);
  const [activity, setActivity] = useState(true);
  const [format, setFormat] = useState(isTract ? 'vector' : 'raster');
  const [speed, setSpeed] = useState(15);
  const [steps, setSteps] = useState(500);
  const handledSeed = useRef(randomSeed);
  const activeSettings = useRef(defaults);
  const [error, setError] = useState('');
  const active = status.phase !== 'paused';

  function send(type, data = {}) {
    worker.current?.postMessage({ type, runId: runId.current, ...data });
  }

  useEffect(() => {
    const instance = new Worker(new URL('../../src/workers/simulation.worker.js', import.meta.url), { type: 'module' });
    worker.current = instance;
    instance.onmessage = ({ data }) => {
      if (data.runId !== runId.current) return;
      if (data.type === 'parcel') {
        setParcel(data.state);
        return;
      }
      setStatus({ snapshot: data.state, phase: data.mode, rate: data.ticksPerSecond, target: data.target });
      if (data.type === 'frame') {
        setSnapshot(data.state);
        setParcel(data.state.parcel);
      }
    };
    instance.onerror = event => {
      setError(event.message || 'Simulation worker failed.');
      setStatus(current => ({ ...current, phase: 'paused' }));
    };
    instance.postMessage({ type: 'reset', runId: ++runId.current, seed: initialSeed, settings: defaults, experiment, format: isTract ? 'vector' : 'raster' });
    return () => {
      instance.terminate();
      worker.current = null;
    };
  }, [initialSeed, experiment]);

  useEffect(() => {
    if (!randomSeed || handledSeed.current === randomSeed) return;
    handledSeed.current = randomSeed;
    restart(randomSeed, activeSettings.current);
  }, [randomSeed]);

  const validDimensions = [draft.width, draft.height].every(value =>
    Number.isInteger(value) && value >= MIN_WORLD && value <= MAX_WORLD);

  const validTracts = !isTract || (tractFields.every(([key, , min, max]) =>
    Number.isFinite(draft[key]) && draft[key] >= min && draft[key] <= max) &&
    Math.ceil(draft.minTract / PATCH) <= Math.floor(draft.maxTract / PATCH));

  function reset() {
    if (!validDimensions || !validTracts) return;
    const nextSeed = seed.trim() ? seed : snapshot?.seed ?? initialSeed;
    restart(nextSeed, draft);
  }

  function restart(nextSeed, settings) {
    activeSettings.current = settings;
    runId.current++;
    setError('');
    setParcel(null);
    setSnapshot(null);
    setStatus(initialStatus);
    send('reset', { seed: nextSeed, settings, experiment, format });
  }

  function play(type) {
    setStatus(current => ({
      ...current, phase: type === 'fast' ? 'fast' : 'playing', rate: 0,
      target: type === 'fast' ? snapshot.tick + steps : 0,
    }));
    send(type, { speed, steps });
  }

  return (
    <section className="agent-experiment">
      <div className="agent-panel">
        <div className="agent-toolbar">
          <button type="button" onClick={() => play('play')} disabled={active || !snapshot}>Play</button>
          <button type="button" onClick={() => send('pause')} disabled={!active}>Pause</button>
          <button type="button" onClick={() => send('step')} disabled={active || !snapshot}>Step</button>
          <button type="button" onClick={reset} disabled={!validDimensions || !validTracts}>Reset</button>
          <label className="agent-view">Speed
            <select value={speed} onChange={event => {
              const next = Number(event.target.value);
              setSpeed(next);
              send('speed', { speed: next });
            }}>
              {[1, 5, 15, 30, 60].map(rate => <option key={rate} value={rate}>{rate} ticks/s</option>)}
            </select>
          </label>
          <label className="agent-view">Batch
            <select value={steps} disabled={active} onChange={event => setSteps(Number(event.target.value))}>
              {[100, 500, 2000, 5000].map(value => <option key={value} value={value}>{value.toLocaleString()} ticks</option>)}
            </select>
          </label>
          <button type="button" onClick={() => play('fast')} disabled={active || !snapshot}>Fast Forward</button>
          <label className="activity-control">
            <input type="checkbox" checked={activity} onChange={event => setActivity(event.target.checked)} />
            Developer activity
          </label>
          <label className="agent-view">View
            <select value={mode} onChange={event => setMode(event.target.value)}>
              <option value="combined">Combined layout</option>
              <option value="land-use">Land use</option>
              <option value="hierarchy">Road hierarchy</option>
              {isTract ? <>
                <option value="tracts">Development tracts</option>
                <option value="lots">Individual lots</option>
              </> : <>
                <option value="progress">Development age</option>
                <option value="density">Development density</option>
              </>}
            </select>
          </label>
          {!isTract && <label className="agent-view">Geometry
            <select value={format} onChange={event => {
              setFormat(event.target.value);
              send('format', { format: event.target.value });
            }}>
              <option value="raster">Raw raster</option>
              <option value="vector">Vectorized</option>
            </select>
          </label>}
        </div>
        <Setup draft={draft} update={setDraft} isTract={isTract} />
        {!validTracts && <small>Use values within the listed ranges and choose tract limits that contain a size on the patch grid.</small>}
      </div>
      <div className="agent-map-shell">
        {error && <p role="alert">{error}</p>}
        {snapshot && <AgentMap snapshot={snapshot} mode={mode} activity={activity} parcel={parcel}
          select={point => status.phase !== 'fast' && send('inspect', { point })} />}
        {parcel && <ParcelDetails parcel={parcel} clear={() => send('inspect', { point: null })} />}
      </div>
      <Status state={status} frameTick={snapshot?.tick ?? 0} mode={mode} activity={activity} />
    </section>
  );
}
