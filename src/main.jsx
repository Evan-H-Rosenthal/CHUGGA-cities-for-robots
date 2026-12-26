import React, { useState, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import MapGeneratorExperiment from './MapGeneratorExperiment.jsx';
import LinearGenerationExperiment from './LinearGenerationExperiment.jsx';
const ParkCirculationLab=lazy(()=>import('./ParkCirculationLab.jsx'));
import './styles.css';

const checkpoints = [
  { id: 'mapgenerator', label: 'Original generator', description: 'Seeded tensor-field streets, blocks and buildings, with pedestrian surface analysis.' },
  { id: 'mapgenerator-metric', label: 'Metric streets', description: 'Real-world road widths, lane markings and metric pedestrian infrastructure.' },
  { id: 'mapgenerator-expanded', label: 'Expanded Street Configuration', description: 'Configurable lane compositions, parking, one-way streets and turning pockets.' },
  { id: 'mapgenerator-linear', label: 'Linear Generation Steps', description: 'Independent generation stages for faster inspection and iteration.' },
  { id: 'mapgenerator-designed-plazas-checkpoint', label: 'Designed Plazas (individual placement)', description: 'Early archetype-based plaza design with navigation-aware individual furniture placement.' },
  { id: 'mapgenerator-designed-plazas', label: 'Designed Plazas (composed modules)', description: 'Coordinated plaza furniture arrangements and rebuilt radial street districts.' },
  { id: 'mapgenerator-upstream-civic', label: 'Upstream Civic Centers', description: 'Integrated radial civic parks, composed public spaces, refined buildings and curbside bus stops.' },
  { id: 'mapgenerator-architectural-plazas', label: 'Upstream Civic Centers · Rooms, Rails & Bays', description: 'Morphology-aware plaza rooms, shared circulation and repeating architectural furnishing bays.' },
  { id: 'mapgenerator-activity-plazas', label: 'Upstream Civic Centers · Activity Programming', description: 'Architectural plaza rooms with programmed gathering areas, public seating, vendor pads and coordinated amenities.' },
  { id: 'mapgenerator-mini-parks', label: 'Upstream Civic Centers · Mini-park algorithms', description: 'Three site-responsive neighborhood park styles, connected entrances, planting and activity gardens.' },
  {id:'mapgenerator-road-refinement',label:'Road Network Refinement',description:'Conservative centerline repairs, canonical intersection approaches and before/after road diagnostics.'},
  {id:'mapgenerator-surface',label:'Road Surface Integrity',description:'Cyclic road corridors, exposed branch cleanup and pavement validation.'},
  {id:'mapgenerator-corridors',label:'Road Corridor Conflicts (latest)',description:'Physical pavement conflicts, sidewalk separation and local road edits.'},
];

function App() {
  const [selection, setSelection] = useState('mapgenerator-corridors');
  const [parkLab,setParkLab]=useState(false);
  const [topCollapsed,setTopCollapsed]=useState(false);
  const [bottomCollapsed,setBottomCollapsed]=useState(false);
  const [seed, setSeed] = useState('42');
  const checkpoint = checkpoints.find(item => item.id === selection);
  const expandedStreets = selection === 'mapgenerator-expanded';
  const corridorCheck=selection==='mapgenerator-corridors';
  const surfaceIntegrity=corridorCheck||selection==='mapgenerator-surface';
  const roadRefinement=surfaceIntegrity||selection==='mapgenerator-road-refinement';
  const miniParkAlgorithms = roadRefinement||selection === 'mapgenerator-mini-parks';
  const activityPlazas = miniParkAlgorithms || selection === 'mapgenerator-activity-plazas';
  const architecturalPlazas = activityPlazas || selection === 'mapgenerator-architectural-plazas';
  const upstreamCivic = architecturalPlazas || selection === 'mapgenerator-upstream-civic';
  const composedPlazas = upstreamCivic || selection === 'mapgenerator-designed-plazas';
  const designedPlazas = composedPlazas || selection === 'mapgenerator-designed-plazas-checkpoint';
  const linearGeneration = selection === 'mapgenerator-linear' || designedPlazas;
  const metricStreets = selection === 'mapgenerator-metric' || expandedStreets;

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
        <LinearGenerationExperiment key={selection} seed={seed} designedPlazas={designedPlazas} composedPlazas={composedPlazas} upstreamCivic={upstreamCivic} architecturalPlazas={architecturalPlazas} activityPlazas={activityPlazas} miniParkAlgorithms={miniParkAlgorithms} roadRefinement={roadRefinement} surfaceIntegrity={surfaceIntegrity} corridorCheck={corridorCheck} topCollapsed={topCollapsed} bottomCollapsed={bottomCollapsed} onToggleTop={()=>setTopCollapsed(v=>!v)} onToggleBottom={()=>setBottomCollapsed(v=>!v)} />
      ) : (
        <MapGeneratorExperiment key={selection} seed={seed} metricStreets={metricStreets} expandedStreets={expandedStreets} topCollapsed={topCollapsed} bottomCollapsed={bottomCollapsed} onToggleTop={()=>setTopCollapsed(v=>!v)} onToggleBottom={()=>setBottomCollapsed(v=>!v)} />
      )}
    </main>
  );
}

createRoot(document.getElementById('root')).render(<App />);
