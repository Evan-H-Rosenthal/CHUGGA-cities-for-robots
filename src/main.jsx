import React, { useState, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import MapGeneratorExperiment from './app/MapGeneratorExperiment.jsx';
import LinearGenerationExperiment from './app/LinearGenerationExperiment.jsx';
const ParkCirculationLab=lazy(()=>import('./app/ParkCirculationLab.jsx'));
import './app/styles.css';

import { checkpoints, defaultCheckpoint, resolveCheckpoint } from './engine/pipeline/checkpoints.js';

function App() {
  const [selection, setSelection] = useState(defaultCheckpoint);
  const [parkLab,setParkLab]=useState(false);
  const [topCollapsed,setTopCollapsed]=useState(false);
  const [bottomCollapsed,setBottomCollapsed]=useState(false);
  const [seed, setSeed] = useState('42');
  const checkpoint = checkpoints.find(item => item.id === selection);
  const { expandedStreets, signalPlan, corridorCheck, surfaceIntegrity, roadRefinement, miniParkAlgorithms, activityPlazas, architecturalPlazas, upstreamCivic, composedPlazas, designedPlazas, linearGeneration, metricStreets } = resolveCheckpoint(selection);

  if(parkLab)return <main><div className="park-lab-nav"><button onClick={()=>setParkLab(false)}>Back to city generator</button></div><Suspense fallback={<p>Loading park lab</p>}><ParkCirculationLab/></Suspense></main>;
  return (
    <main className={(topCollapsed?'mg-top-collapsed ':'')+(bottomCollapsed?'mg-bottom-collapsed':'')}>
      <form onSubmit={event => event.preventDefault()}>
        <label>
          Algorithm checkpoint
          <select value={selection} onChange={event => setSelection(event.target.value)}>
            <optgroup label="ProbableTrain MapGenerator · development history">
              {checkpoints.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
            </optgroup>
          </select>
        </label>
        <button type="button" onClick={()=>setParkLab(true)}>Go to park lab</button>
        <label>
          Seed
          <input value={seed} onChange={event => setSeed(event.target.value)} spellCheck={false} />
        </label>
        <p className="checkpoint-description">{checkpoint.description}</p>
        <div className="project-intro">
          <strong>Procedural City Generator</strong>
          <p>An actively developed tool for generating realistic, metric urban environments for autonomous sidewalk delivery robot simulation. The current experiments focus on 2D city geometry and pedestrian navigation.</p>
        </div>
      </form>
      {linearGeneration ? (
        <LinearGenerationExperiment key={selection} seed={seed} designedPlazas={designedPlazas} composedPlazas={composedPlazas} upstreamCivic={upstreamCivic} architecturalPlazas={architecturalPlazas} activityPlazas={activityPlazas} miniParkAlgorithms={miniParkAlgorithms} roadRefinement={roadRefinement} surfaceIntegrity={surfaceIntegrity} signalPlan={signalPlan} corridorCheck={corridorCheck} topCollapsed={topCollapsed} bottomCollapsed={bottomCollapsed} onToggleTop={()=>setTopCollapsed(v=>!v)} onToggleBottom={()=>setBottomCollapsed(v=>!v)} />
      ) : (
        <MapGeneratorExperiment key={selection} seed={seed} metricStreets={metricStreets} expandedStreets={expandedStreets} topCollapsed={topCollapsed} bottomCollapsed={bottomCollapsed} onToggleTop={()=>setTopCollapsed(v=>!v)} onToggleBottom={()=>setBottomCollapsed(v=>!v)} />
      )}
    </main>
  );
}

createRoot(document.getElementById('root')).render(<App />);
