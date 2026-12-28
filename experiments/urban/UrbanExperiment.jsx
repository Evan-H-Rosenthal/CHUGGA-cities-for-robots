import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Footprint, polygonPath } from '../../src/viewer/Footprint.jsx';
import { MapViewport } from '../../src/viewer/StreetViewport.jsx';
import { urbanDefaults, worldLimits } from './index.js';

const categories = [['local', 4.8, 'Local'], ['collector', 8, 'Collector'], ['arterial', 13, 'Arterial']];

function UrbanMap({ city, view }) {
  const paths = useMemo(() => Object.fromEntries(categories.map(([type]) => [type, city.roads
    .filter(road => road.type === type).map(({ a, b }) => {
      const start = city.nodes[a], end = city.nodes[b];
      return 'M' + start.x.toFixed(3) + ' ' + start.y.toFixed(3) + 'L' + end.x.toFixed(3) + ' ' + end.y.toFixed(3);
    }).join('')])), [city]);
  return (
    <MapViewport key={city.width + 'x' + city.height} width={city.width} height={city.height} mode="urban-map" baseline>
      {view === 'blocks' && city.blocks.map((block, i) => (
        <Footprint key={i} className="urban-block" d={polygonPath(block.ring)}>
          <title>{Math.round(block.area).toLocaleString()} m² · {Math.round(block.width)} m minimum width</title>
        </Footprint>
      ))}
      {categories.map(([type, width]) => <path key={type} className={'urban-road urban-' + type} d={paths[type]}
        strokeWidth={view === 'blocks' ? 1.5 : width} />)}
      {city.masks.map(({ kind, ring }, i) => <polygon key={i} className={'urban-' + kind} points={ring.map(({ x, y }) => x + ',' + y).join(' ')} />)}
      {view === 'hierarchy' && city.status.centers?.map((center, i) => (
        <circle key={i} className="urban-center" cx={center.x} cy={center.y} r={4.5}><title>Demand center {i + 1}</title></circle>
      ))}
    </MapViewport>
  );
}

export default function UrbanExperiment({ experiment, seed }) {
  const [draft, setDraft] = useState(() => urbanDefaults(experiment));
  const [view, setView] = useState('hierarchy');
  const [city, setCity] = useState(null);
  const [busy, setBusy] = useState(true);
  const [running, setRunning] = useState(false);
  const [fast, setFast] = useState(false);
  const [done, setDone] = useState(false);
  const [speed, setSpeed] = useState(6);
  const [error, setError] = useState('');
  const worker = useRef(null);
  const runId = useRef(0);

  function send(type, options = {}) {
    worker.current?.postMessage({ type, runId: runId.current, ...options });
  }

  function reset(settings) {
    const nextSeed = seed.trim() ? seed : String(crypto.getRandomValues(new Uint32Array(1))[0]);
    runId.current++;
    setBusy(true);
    setError('');
    setRunning(false);
    setFast(false);
    send('reset', { id: experiment.id, seed: nextSeed, settings });
  }

  useEffect(() => {
    const instance = new Worker(new URL('../../src/workers/urban.worker.js', import.meta.url), { type: 'module' });
    worker.current = instance;
    instance.onmessage = ({ data }) => {
      if (data.runId !== runId.current) return;
      setBusy(false);
      if (data.error) {
        setError(data.error);
        setRunning(false);
        return;
      }
      setCity(data.state);
      setRunning(data.running);
      if (!data.running) setFast(false);
      setDone(data.complete);
    };
    instance.onerror = event => { setError(event.message || 'Urban generation failed'); setBusy(false); setRunning(false); };
    reset(draft);
    return () => instance.terminate();
  }, []);

  const current = city?.status;
  const inRange = (key, min, max) => Number.isInteger(draft[key]) && draft[key] >= min && draft[key] <= max;
  const valid = ['width', 'height'].every(key => inRange(key, ...worldLimits)) &&
    experiment.parameters.every(({ key, min, max, initial }) => typeof initial === 'boolean' || inRange(key, min, max));
  function number(key, label, min, max) {
    return <label key={key}>{label}<input type="number" min={min} max={max} value={draft[key]}
      onChange={e => setDraft({ ...draft, [key]: e.target.value === '' ? '' : Number(e.target.value) })} /></label>;
  }

  function play(type) {
    setRunning(true);
    setFast(type === 'fast');
    send(type);
  }

  return (
    <section className="agent-experiment urban-experiment">
      <div className="agent-panel">
        <div className="agent-toolbar">
          <button type="button" onClick={() => reset(draft)} disabled={!valid || busy}>
            {experiment.iterative ? 'Reset' : 'Regenerate'}
          </button>
          {experiment.iterative && <>
            <button type="button" disabled={busy || running || done} onClick={() => play('play')}>Play</button>
            <button type="button" disabled={!running} onClick={() => send('pause')}>Pause</button>
            <button type="button" disabled={busy || running || done} onClick={() => send('step')}>Step</button>
            <button type="button" disabled={busy || running || done} onClick={() => play('fast')}>Fast Forward</button>
            <label className="agent-view">Speed<select value={speed} onChange={e => {
              const next = Number(e.target.value);
              setSpeed(next);
              send('speed', { speed: next });
            }}>
              {[2, 6, 12].map(n => <option value={n} key={n}>{n} ticks/s</option>)}
            </select></label>
          </>}
          <label className="agent-view">View<select value={view} onChange={e => setView(e.target.value)}>
            <option value="hierarchy">Road hierarchy</option><option value="blocks">Urban blocks</option>
          </select></label>
        </div>
        <details className="agent-settings">
          <summary>Generation settings</summary>
          <div className="agent-fields">
            {number('width', 'Width (m)', ...worldLimits)}
            {number('height', 'Height (m)', ...worldLimits)}
            <label>Terrain<select value={draft.terrain} onChange={e => setDraft({ ...draft, terrain: e.target.value })}>
              <option value="coast">Coast and park</option><option value="park">Inland with park</option><option value="plain">Inland</option>
            </select></label>
            {experiment.parameters.map(({ key, label, min, max, initial }) => typeof initial === 'boolean'
              ? <label key={key} className="activity-control"><input type="checkbox" checked={draft[key]}
                onChange={e => setDraft({ ...draft, [key]: e.target.checked })} />{label}</label>
              : number(key, label, min, max))}
          </div>
        </details>
      </div>
      <div className="agent-map-shell">
        {error && <p role="alert">{error}</p>}
        {city && <UrbanMap city={city} view={view} />}
      </div>
      <footer className="agent-status">
        {busy && <div role="status">Generating street network…</div>}
        {fast && <div role="status">Fast forwarding to tick {current.limit}…</div>}
        {city && <div className="agent-metrics">
          <span>{city.width} × {city.height} m</span><span>Seed {city.seed}</span>
          <span>{city.blocks.length} urban blocks</span><span>{city.components} road components</span>
          {current.regions !== undefined && <span>{current.regions} primary cells</span>}
          {current.tick !== undefined && <>
            <span>Tick <output>{current.tick}</output> / {current.limit}</span>
            <span>{current.investments} major routes built</span>
            <span>Demand served {current.moved.toFixed(1)} · unmet {current.unsatisfied.toFixed(1)}</span>
          </>}
          {view === 'hierarchy' && categories.filter(([type]) => city.lengths[type] > 0).map(([type, , label]) =>
            <span key={type}><i className={'agent-key agent-' + type} />{label}</span>)}
        </div>}
      </footer>
    </section>
  );
}
