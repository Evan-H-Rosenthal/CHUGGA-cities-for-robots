export const defaultCheckpoint = 'mapgenerator-corridors';

export const checkpoints = [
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
  {id:'mapgenerator-corridors',label:'Road Corridor Conflicts',description:'Physical pavement conflicts, sidewalk separation and local road edits.'},
  {id:'mapgenerator-corridors-signals',label:'Intersection and Crosswalk Signals',description:'Plan far-side lane heads and two-ended pedestrian signals together.'},
];

export function resolveCheckpoint(selection) {
  const expandedStreets = selection === 'mapgenerator-expanded';
  const signalPlan=selection==='mapgenerator-corridors-signals';
  const corridorCheck=signalPlan||selection==='mapgenerator-corridors';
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

  return {
    expandedStreets,
    ...(signalPlan&&{signalPlan}),
    corridorCheck,
    surfaceIntegrity,
    roadRefinement,
    miniParkAlgorithms,
    activityPlazas,
    architecturalPlazas,
    upstreamCivic,
    composedPlazas,
    designedPlazas,
    linearGeneration,
    metricStreets
  };
}
