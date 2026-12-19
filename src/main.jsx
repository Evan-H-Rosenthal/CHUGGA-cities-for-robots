import React, { useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import AgentExperiment from './AgentExperiment.jsx';
import UrbanExperiment from './UrbanExperiment.jsx';
import MapGeneratorExperiment from './MapGeneratorExperiment.jsx';
import LinearGenerationExperiment from './LinearGenerationExperiment.jsx';
import { urbanExperiments } from './city/urban/index.js';
import { agentExperiment } from './city/agents/index.js';
import { tractExperiment } from './city/agents/tracts.js';
import { cityExperiments, generateCity } from './city/index.js';
import { neighborhoodDefaults } from './city/residential.js';
import { MapLegend } from './CityLayers.jsx';
import { SIZE } from './streets/geometry.js';
import { algorithms, generateStreets } from './streets/index.js';
import StreetViewport from './StreetViewport.jsx';
import './styles.css';

const numericSettings = [
  { key: 'curvature', label: 'Corner rounding', min: 0, max: 22, unit: 'm' },
  { key: 'variation', label: 'Orientation variation', min: 0, max: 32, unit: '°' },
  { key: 'spacing', label: 'Street spacing', min: 36, max: 82, unit: 'm' },
];

function App() {
  const [selection, setSelection] = useState('land-use');
  const [seed, setSeed] = useState('42');
  const [appliedSeed, setAppliedSeed] = useState(seed);
  const [mode, setMode] = useState('combined');
  const [agentMode, setAgentMode] = useState('combined');
  const [tractMode, setTractMode] = useState('combined');
  const [randomSeed, requestRandomSeed] = useState(null);
  const expandedStreets = selection === 'mapgenerator-expanded';
  const upstreamCivic = selection === 'mapgenerator-upstream-civic';
  const composedPlazas = upstreamCivic || selection === 'mapgenerator-designed-plazas';
  const designedPlazas = composedPlazas || selection === 'mapgenerator-designed-plazas-checkpoint';
  const linearGeneration = selection === 'mapgenerator-linear' || designedPlazas;
  const metricStreets = selection === 'mapgenerator-metric' || expandedStreets;
  const isMapGenerator = selection === 'mapgenerator' || metricStreets || linearGeneration;
  const urban = urbanExperiments.find(experiment => experiment.id === selection);
  const isTract = selection === tractExperiment.id;
  const isAgent = isTract || selection === agentExperiment.id;
  const [settings, setSettings] = useState(neighborhoodDefaults);
  const baseline = algorithms.find(algorithm => algorithm.id === selection);
  const layout = useMemo(() => isAgent || urban || isMapGenerator ? null : baseline
    ? { size: SIZE, roads: generateStreets(baseline, appliedSeed), districts: [], features: [] }
    : generateCity(selection, appliedSeed, settings), [isAgent, urban, isMapGenerator, baseline, selection, appliedSeed, settings]);
  const activeMode = baseline ? 'hierarchy' : mode;

  return (
    <main>
      <form onSubmit={event => {
        event.preventDefault();
        if (!isAgent && !urban && !isMapGenerator) setAppliedSeed(seed.trim() ? seed : String(crypto.getRandomValues(new Uint32Array(1))[0]));
      }}>
        <label>
          Algorithm
          <select value={selection} onChange={event => {
            setSelection(event.target.value);
            if (seed.trim()) setAppliedSeed(seed);
          }}>
            <optgroup label="Urban street experiments">
              {urbanExperiments.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
            </optgroup>
            <optgroup label="Imported generator">
              <option value="mapgenerator">ProbableTrain MapGenerator</option>
              <option value="mapgenerator-metric">ProbableTrain MapGenerator · Metric streets</option>
              <option value="mapgenerator-expanded">ProbableTrain MapGenerator · Expanded Street Configuration</option>
              <option value="mapgenerator-linear">ProbableTrain MapGenerator · Linear Generation Steps</option>
              <option value="mapgenerator-upstream-civic">ProbableTrain MapGenerator · Upstream Civic Centers</option>
              <option value="mapgenerator-designed-plazas">ProbableTrain MapGenerator · Designed Plazas</option>
              <option value="mapgenerator-designed-plazas-checkpoint">ProbableTrain MapGenerator · Designed Plazas (individual placement checkpoint)</option>
            </optgroup>
            <optgroup label="City experiments">
              {[...cityExperiments, agentExperiment, tractExperiment].map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
            </optgroup>
            <optgroup label="Street baselines">
              {algorithms.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
            </optgroup>
          </select>
        </label>
        <label>
          Seed
          <input value={seed} onChange={event => setSeed(event.target.value)} spellCheck={false} />
        </label>
        {selection === agentExperiment.id && (
          <button className="random-seed" type="button" onClick={() => {
            let next;
            do { next = String(crypto.getRandomValues(new Uint32Array(1))[0]); } while (next === seed);
            setSeed(next);
            requestRandomSeed(next);
          }}>Randomize seed</button>
        )}
        {!isAgent && !urban && !isMapGenerator && <button type="submit">Regenerate</button>}
        {!isAgent && !urban && !isMapGenerator && <label>
          View
          <select value={activeMode} disabled={Boolean(baseline)} onChange={event => setMode(event.target.value)}>
            <option value="land-use">Land use</option>
            <option value="hierarchy">Road hierarchy</option>
            <option value="combined">Combined layout</option>
          </select>
        </label>}
        {selection === 'neighborhood-tensor' && (
          <div className="planning-controls">
            {numericSettings.map(({ key, label, min, max, unit }) => (
              <label key={key}>
                <span>{label} <output>{settings[key]}{unit === 'm' ? ' m' : unit}</output></span>
                <input type="range" min={min} max={max} value={settings[key]}
                  onChange={event => setSettings(current => ({ ...current, [key]: Number(event.target.value) }))} />
              </label>
            ))}
            <label>
              Pattern
              <select value={settings.pattern}
                onChange={event => setSettings(current => ({ ...current, pattern: event.target.value }))}>
                <option value="mixed">Varies by neighborhood</option>
                <option value="grid">Grid</option>
                <option value="loops">Loops</option>
                <option value="courts">Courts</option>
              </select>
            </label>
          </div>
        )}
      </form>
      {isMapGenerator ? (
        linearGeneration ? <LinearGenerationExperiment key={selection} seed={seed} designedPlazas={designedPlazas} composedPlazas={composedPlazas} upstreamCivic={upstreamCivic} /> :
          <MapGeneratorExperiment seed={seed} metricStreets={metricStreets} expandedStreets={expandedStreets} />
      ) : urban ? (
        <UrbanExperiment key={selection} experiment={urban} seed={seed} />
      ) : isAgent ? (
        <AgentExperiment key={selection} experiment={selection} seed={seed} initialSeed={appliedSeed}
          randomSeed={isTract ? null : randomSeed}
          mode={isTract ? tractMode : agentMode} setMode={isTract ? setTractMode : setAgentMode} />
      ) : (
        <>
          <StreetViewport key={layout.size} layout={layout} mode={activeMode} baseline={Boolean(baseline)} />
          <MapLegend mode={activeMode} layout={layout} />
        </>
      )}
    </main>
  );
}

createRoot(document.getElementById('root')).render(<App />);
