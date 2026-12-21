import { buildPedestrianSemantics, createPedestrianStages } from './semantics/index.js';

let engine;
let completed = 0;
let running = false;
let session, streets, buildings, ground, groundPreview, model;
let streetCity, buildingCity, streetSourceKey;

const pick = (settings, keys) => Object.fromEntries(keys.map(key => [key, settings[key]]));

self.onmessage = async ({ data }) => {
  if (data.type === 'initialize') {
    try {
      engine = await import(/* @vite-ignore */ data.url);
      postMessage({ type: 'ready', groups: engine.parameterGroups, defaults: engine.defaults });
    } catch (error) {
      postMessage({ type: 'error', message: error.message });
    }
    return;
  }
  if (data.type !== 'stage' || running) return;
  const { stage, requestId } = data;
  if (!engine || !Number.isInteger(stage) || stage < 1 || stage > 6 || stage > completed + 1) {
    postMessage({ type: 'error', requestId, message: 'Complete the preceding checkpoints first.' });
    return;
  }
  running = true;
  completed = stage - 1;
  // A rerun releases downstream checkpoints but keeps its dependencies available.
  if (stage <= 1) { session = streetCity = null; streetSourceKey = null; }
  if (stage <= 2) streets = null;
  if (stage <= 3) buildings = buildingCity = null;
  if (stage <= 4) ground = groundPreview = null;
  if (stage <= 5) model = null;
  const report = update => postMessage({ type: 'progress', requestId, stage, ...update });
  const started = performance.now();
  try {
    let result;
    if (stage === 1) {
      report({ message: 'Creating tensor fields and water' });
      session = await engine.createMapCheckpoints(data.seed, { ...data.settings, designRadialCenters: !!data.designedPlazas, repairCircularRings: !!data.composedPlazas, rebuildRadialGraph: !!data.composedPlazas, upstreamCivicCenters: !!data.upstreamCivic }, report);
      result = { city: session.terrain };
    } else if (stage === 2) {
      const local = { ...pick(data.settings, ['minorSpacing', 'minorTest', 'minorLookahead', 'collideEarly', 'smallParks']),
        designRadialCenters: !!data.designedPlazas, repairCircularRings: !!data.composedPlazas, rebuildRadialGraph: !!data.composedPlazas, upstreamCivicCenters: !!data.upstreamCivic };
      const key = JSON.stringify(local);
      if (!streetCity || key !== streetSourceKey) {
        streetCity = await session.streets(local, report);
        streetSourceKey = key;
      } else report({ message: 'Reusing the generated street graph', roads: streetCity.roads });
      report({ message: 'Assigning lane configurations and road widths' });
      streets = createPedestrianStages(streetCity, { metricStreets: true, expandedSettings: data.streetSettings, designedPlazas: !!data.designedPlazas, composedPlazas: !!data.composedPlazas, refinedUrban: !!data.upstreamCivic });
      result = { city: streetCity, streets: streets.preview() };
    } else if (stage === 3) {
      buildingCity = await session.buildings(pick(data.settings, ['minArea', 'shrinkSpacing', 'chanceNoDivide', 'vacantLots']), report);
      buildings = streets.buildings(buildingCity, report);
      result = { city: buildingCity, ...buildings.preview() };
    } else if (stage === 4) {
      ground = buildings.ground(report);
      groundPreview = ground.preview();
      result = { semantics: groundPreview };
    } else if (stage === 5) {
      model = ground.furniture(report);
      result = { semantics: { ...groundPreview, ...model.geometry } };
    } else {
      report({ message: 'Evaluating robot clearance and pedestrian connectivity' });
      result = { semantics: buildPedestrianSemantics(model, data.robot) };
    }
    completed = stage;
    postMessage({ type: 'checkpoint', requestId, stage, elapsed: performance.now() - started, ...result });
  } catch (error) {
    postMessage({ type: 'error', requestId, stage, message: error.message });
  } finally {
    running = false;
  }
};
