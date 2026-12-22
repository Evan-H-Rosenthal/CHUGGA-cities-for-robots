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
  { id: 'mapgenerator-large-parks', label: 'Upstream Civic Centers · Large Park Architecture', description: 'Destination-driven large parks, recreational facilities, lakes and hierarchical pedestrian paths.' },
  { id: 'mapgenerator-landscape-rooms', label: 'Upstream Civic Centers · Landscape Rooms', description: 'Composed landscape rooms, interior spines, meadows, woodland trails and connected scenic circuits.' },
  { id: 'mapgenerator-landscape-composition', label: 'Upstream Civic Centers · Landscape Composition (latest)', description: 'Landscape-first park concepts, grown water and canopy, activity centers and terrain-responsive paths.' },
];

function App() {
  const [selection, setSelection] = useState('mapgenerator-landscape-composition');
  const [parkLab,setParkLab]=useState(false);
  const [seed, setSeed] = useState('42');
  const checkpoint = checkpoints.find(item => item.id === selection);
  const expandedStreets = selection === 'mapgenerator-expanded';
  const landscapeRooms=selection==='mapgenerator-landscape-rooms';
  const landscapeComposition=selection==='mapgenerator-landscape-composition';
  const largeParkArchitecture=landscapeComposition||landscapeRooms||selection==='mapgenerator-large-parks';
  const activityPlazas = largeParkArchitecture||selection === 'mapgenerator-activity-plazas';
  const architecturalPlazas = activityPlazas || selection === 'mapgenerator-architectural-plazas';
  const upstreamCivic = architecturalPlazas || selection === 'mapgenerator-upstream-civic';
  const composedPlazas = upstreamCivic || selection === 'mapgenerator-designed-plazas';
  const designedPlazas = composedPlazas || selection === 'mapgenerator-designed-plazas-checkpoint';
  const linearGeneration = selection === 'mapgenerator-linear' || designedPlazas;
  const metricStreets = selection === 'mapgenerator-metric' || expandedStreets;

  if(parkLab)return <main><div className="park-lab-nav"><button onClick={()=>setParkLab(false)}>Back to city generator</button></div><Suspense fallback={<p>Loading park lab</p>}><ParkCirculationLab/></Suspense></main>;
  return (
    <main>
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
        <LinearGenerationExperiment key={selection} seed={seed} designedPlazas={designedPlazas} composedPlazas={composedPlazas} upstreamCivic={upstreamCivic} architecturalPlazas={architecturalPlazas} activityPlazas={activityPlazas} largeParkArchitecture={largeParkArchitecture} landscapeRooms={landscapeRooms} landscapeComposition={landscapeComposition} />
      ) : (
        <MapGeneratorExperiment key={selection} seed={seed} metricStreets={metricStreets} expandedStreets={expandedStreets} />
      )}
    </main>
  );
}

createRoot(document.getElementById('root')).render(<App />);
