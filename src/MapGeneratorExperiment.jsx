import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MapViewport } from './StreetViewport.jsx';
import { PedestrianDiagnostics, PedestrianSemanticsMap, semanticViews } from './PedestrianSemanticsMap.jsx';
import { robotDefaults, robotFields, validRobot } from './city/semantics/robot.js';

const options = [
  ['combined', 'Original city layout'], ['tensor', 'Tensor fields'], ['roads', 'Road hierarchy'],
  ['water', 'Parks and water'], ['blocks', 'City blocks'], ['buildings', 'Building footprints'],
  ...semanticViews,
];
const roadStyles = [['minor', 2], ['major', 4], ['riverbank', 4], ['main', 5], ['coastal', 5]];
const coord = ({ x, y }) => x.toFixed(3) + ' ' + y.toFixed(3);
const line = points => points.length ? 'M' + points.map(coord).join('L') : '';
const rings = polygons => polygons.filter(p => p.length >= 3).map(p => line(p) + 'Z').join('');

function MapGeneratorMap({ city, view }) {
  const paths = useMemo(() => {
    const field = { major: '', minor: '' };
    for (const sample of city.tensor.samples) {
      for (const family of ['major', 'minor']) {
        const v = sample[family], p = sample.point, half = city.tensor.spacing * 0.42;
        if (v.x || v.y) field[family] += line([
          { x: p.x - v.x * half, y: p.y - v.y * half },
          { x: p.x + v.x * half, y: p.y + v.y * half },
        ]);
      }
    }
    return {
      field, sea: rings([city.water.sea]), river: rings([city.water.river]), coast: line(city.water.coastline),
      parks: rings([...city.parks.large, ...city.parks.small]), blocks: rings(city.blocks), buildings: rings(city.buildings),
      roads: Object.fromEntries(roadStyles.map(([kind]) => [kind, city.roads[kind].map(line).join('')])),
    };
  }, [city]);
  const showRoads = view === 'combined' || view === 'roads';
  return <MapViewport key={city.width + 'x' + city.height} width={city.width} height={city.height} mode="mapgenerator" baseline>
    <path className="mg-water" d={paths.sea} />
    <path className="mg-coast" d={paths.coast} strokeWidth="30" />
    <path className="mg-water" d={paths.river} />
    {(view === 'combined' || view === 'water' || view === 'tensor') && <path className="mg-parks" d={paths.parks} />}
    {view === 'blocks' && <path className="mg-blocks" d={paths.blocks} />}
    {(view === 'buildings' || view === 'combined') && <path className="mg-buildings" d={paths.buildings} />}
    {showRoads && roadStyles.map(([kind, width]) =>
      <path key={kind} className="mg-outline" d={paths.roads[kind]} strokeWidth={width + 1.35} />)}
    {showRoads && roadStyles.map(([kind, width]) =>
      <path key={kind} className={'mg-road mg-' + kind} d={paths.roads[kind]} strokeWidth={width} />)}
    {view === 'tensor' && <>
      <path className="mg-field-major" d={paths.field.major} strokeWidth="0.9" />
      <path className="mg-field-minor" d={paths.field.minor} strokeWidth="0.85" />
      {city.tensor.bases.map(({ type, center }, i) => type === 'grid'
        ? <rect key={i} className="mg-grid-center" x={center.x - 3} y={center.y - 3} width="6" height="6"><title>Grid basis</title></rect>
        : <circle key={i} className="mg-radial-center" cx={center.x} cy={center.y} r="4"><title>Radial basis</title></circle>)}
    </>}
  </MapViewport>;
}

export default function MapGeneratorExperiment({ seed }) {
  const [groups, setGroups] = useState([]);
  const [draft, setDraft] = useState(null);
  const [city, setCity] = useState(null);
  const [semantics, setSemantics] = useState(null);
  const [robot, setRobot] = useState(robotDefaults);
  const [semanticBusy, setSemanticBusy] = useState(true);
  const [semanticError, setSemanticError] = useState('');
  const [view, setView] = useState('combined');
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const worker = useRef(null);
  const semanticWorker = useRef(null);
  const appliedRobot = useRef(robotDefaults);
  const root = new URL(import.meta.env.BASE_URL + 'vendor/mapgenerator/', window.location.href).href;

  function generate(settings) {
    const appliedSeed = seed.trim() ? seed : String(crypto.getRandomValues(new Uint32Array(1))[0]);
    setBusy(true);
    setError('');
    semanticWorker.current?.terminate();
    semanticWorker.current = null;
    setSemanticBusy(true);
    setSemanticError('');
    appliedRobot.current = validRobot(robot) ? robot : appliedRobot.current;
    worker.current.postMessage({ type: 'generate', seed: appliedSeed, settings });
  }

  useEffect(() => {
    const instance = new Worker(new URL('./city/mapgenerator.worker.js', import.meta.url), { type: 'module' });
    worker.current = instance;
    instance.onmessage = ({ data }) => {
      if (data.type === 'ready') {
        setGroups(data.groups);
        setDraft(data.defaults);
        generate(data.defaults);
      } else if (data.type === 'city') {
        setCity(data.city);
        setSemantics(null);
        setBusy(false);
        const analysis = new Worker(new URL('./city/semantics/semantics.worker.js', import.meta.url), { type: 'module' });
        semanticWorker.current = analysis;
        analysis.onmessage = ({ data }) => {
          if (semanticWorker.current !== analysis) return;
          if (data.semantics) setSemantics(data.semantics);
          setSemanticError(data.error ?? '');
          setSemanticBusy(false);
        };
        analysis.onerror = event => {
          if (semanticWorker.current !== analysis) return;
          setSemanticError(event.message || 'Semantic geometry worker failed');
          setSemanticBusy(false);
        };
        analysis.postMessage({ city: data.city, robot: appliedRobot.current });
      } else {
        setError(data.message);
        setBusy(false);
        setSemanticBusy(false);
      }
    };
    instance.onerror = event => { setError(event.message || 'MapGenerator worker failed'); setBusy(false); setSemanticBusy(false); };
    instance.postMessage({ type: 'initialize', url: new URL('engine.mjs', root).href });
    return () => {
      instance.terminate();
      semanticWorker.current?.terminate();
      semanticWorker.current = null;
    };
  }, []);

  function download() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(semantics ? { ...city, semantics } : city, null, 2)], { type: 'application/json' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'mapgenerator-geometry.json';
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function applyClearance() {
    setSemanticBusy(true);
    setSemanticError('');
    appliedRobot.current = robot;
    semanticWorker.current.postMessage({ robot });
  }

  const diagnosticView = semanticViews.some(([key]) => view === key);
  const valid = draft && groups.every(group => group.fields.every(({ key, initial, min, max }) =>
    typeof initial === 'boolean' || (Number.isFinite(draft[key]) && draft[key] >= min && draft[key] <= max)));
  return (
    <section className="agent-experiment mg-experiment">
      <div className="agent-panel">
        <div className="agent-toolbar">
          <button type="button" disabled={busy || !valid} onClick={() => generate(draft)}>Regenerate</button>
          <label className="agent-view">View<select value={view} onChange={e => setView(e.target.value)}>
            {options.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select></label>
          <button type="button" disabled={!city || (diagnosticView && semanticBusy)} onClick={download}>
            Download geometry JSON
          </button>
        </div>
        {draft && <details className="agent-settings">
          <summary>MapGenerator settings</summary>
          {groups.map(({ label, fields }) => <fieldset className="agent-fields mg-settings" key={label}>
            <legend>{label}</legend>
            {fields.map(({ key, label, initial, min, max, step }) => typeof initial === 'boolean'
              ? <label className="activity-control" key={key}><input type="checkbox" checked={draft[key]}
                onChange={e => setDraft({ ...draft, [key]: e.target.checked })} />{label}</label>
              : <label key={key}>{label}<input type="number" min={min} max={max} step={step} value={draft[key]}
                onChange={e => setDraft({ ...draft, [key]: e.target.value === '' ? '' : Number(e.target.value) })} /></label>)}
          </fieldset>)}
        </details>}
        <details className="agent-settings">
          <summary>Robot clearance</summary>
          <fieldset className="agent-fields mg-settings">
            <legend>Footprint and margin</legend>
            {robotFields.map(({ key, label, min, max }) =>
              <label key={key}>{label}<input type="number" min={min} max={max} step="0.05" value={robot[key]}
                onChange={e => setRobot({ ...robot, [key]: e.target.value === '' ? '' : Number(e.target.value) })} /></label>)}
            <button type="button" disabled={!semantics || semanticBusy || !validRobot(robot)}
              onClick={applyClearance}>Evaluate clearance</button>
          </fieldset>
        </details>
      </div>
      <div className="agent-map-shell">
        {error && <p role="alert">{error}</p>}
        {diagnosticView && semanticError && <p role="alert">Pedestrian geometry failed. {semanticError}</p>}
        {city && (diagnosticView
          ? <PedestrianSemanticsMap key={city.width + 'x' + city.height} city={city} semantics={semantics} view={view} />
          : <MapGeneratorMap city={city} view={view} />)}
      </div>
      <footer className="agent-status">
        {busy && <div role="status">Generating MapGenerator geometry…</div>}
        {!busy && semanticBusy && <div role="status">Computing pedestrian geometry and clearance…</div>}
        <div className="agent-metrics">
          {city && <>
            <span>{city.width} × {city.height} m</span><span>Seed {city.seed}</span>
            <span>{city.blocks.length} blocks · {city.buildings.length} footprints</span>
            {view === 'roads' && ['main', 'major', 'minor'].map(kind =>
              <span className="mg-road-legend" key={kind}><i className={'mg-key mg-key-' + kind} />
                {kind[0].toUpperCase() + kind.slice(1)}</span>)}
            {diagnosticView && semantics && <PedestrianDiagnostics semantics={semantics} view={view} />}
            {city.settings.water && (!city.water.sea.length || !city.water.river.length) && <span>Upstream water trace incomplete</span>}
          </>}
          <span><a href="https://github.com/ProbableTrain/MapGenerator">MapGenerator by ProbableTrain and contributors</a></span>
          <span><a href={new URL('COPYING.LESSER', root).href}>LGPL-3.0-only</a></span>
          <span><a href={new URL('NOTICE.md', root).href}>Notices and rebuild</a></span>
          <span><a href={new URL('source.tar.gz', root).href} download>Engine source</a></span>
        </div>
      </footer>
    </section>
  );
}
