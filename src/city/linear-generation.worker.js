import {corridorAtlas} from './corridor-atlas.js';
import { createPlazaDataset, PLAZA_SCHEMA, ARCHITECTURAL_PLAZA_SCHEMA, ACTIVITY_PLAZA_SCHEMA } from './plaza-dataset.js';
import { architecturalTraceRecords } from './plaza-export-validation.js';
import { ARCHITECTURAL_OVERLAY_VERSION, ACTIVITY_OVERLAY_VERSION, architecturalOverlayStyles } from './plaza-architectural-overlay.js';
import { createPlazaPdf } from './plaza-contact-sheets.js';
import { createParkContactSheet } from './large-park-diagrams.js';
import { createParkDataset, parkDiagnostics } from './park-dataset.js';
import { createParkPdf, createParkSvg } from './park-contact-sheets.js';
import { createRoadSvg, createRoadPng } from './road-export.js';
import parkDocumentation from '../../docs/park-export.md?raw';
import miniParkDocumentation from '../../docs/mini-park-algorithms.md?raw';
import vegetationDocumentation from '../../docs/vegetation.md?raw';
import documentation from '../../docs/plaza-export-algorithm.md?raw';
import { buildPedestrianSemantics, createPedestrianStages } from './semantics/index.js';

let engine;
let completed = 0;
let running = false;
let session, streets, buildings, ground, groundPreview, model;
let streetCity, buildingCity, streetSourceKey, finalSemantics, diagnosticsText;
let stageInputs = [];
const revision = typeof __CHUGGA_REVISION__ === 'undefined' ? 'unavailable' : __CHUGGA_REVISION__;
const sourceModified = typeof __CHUGGA_SOURCE_MODIFIED__ === 'undefined' ? null : __CHUGGA_SOURCE_MODIFIED__;
const diagnosticFilename = 'current-plaza-diagnostics.json';
let diagnosticStorage = 'memory';

async function saveDiagnostics() {
  const architectural = stageInputs.some(stage => stage.architecturalPlazas);
  const activity = stageInputs.some(stage => stage.activityPlazas);
  diagnosticsText = JSON.stringify({ schemaVersion: activity ? ACTIVITY_PLAZA_SCHEMA : architectural ? ARCHITECTURAL_PLAZA_SCHEMA : PLAZA_SCHEMA, seed: buildingCity.seed, sourceRevision: revision, sourceModified,
    stageInputs, experiment: stageInputs.some(stage=>stage.corridorCheck)?'Road Corridor Conflicts':stageInputs.some(stage=>stage.surfaceIntegrity)?'Road Surface Integrity':stageInputs.some(stage=>stage.roadRefinement)?'Road Network Refinement':stageInputs.some(stage=>stage.miniParkAlgorithms)?'Mini-park algorithms':stageInputs.some(stage=>stage.landscapeComposition)?'Landscape Composition':stageInputs.some(stage=>stage.landscapeRooms)?'Landscape Rooms':stageInputs.some(stage=>stage.largeParkArchitecture)?'Large Park Architecture':activity ? 'Activity Programming' : architectural ? 'Rooms, Rails & Bays' : 'Upstream Civic Centers',
    ...(activity && { amenityAllocation: model.geometry.plazaAmenityAllocation }),
    ...(architectural && { visualDiagnostics: { version: activity ? ACTIVITY_OVERLAY_VERSION : ARCHITECTURAL_OVERLAY_VERSION, styles: architecturalOverlayStyles } }),
    plazas: architectural ? architecturalTraceRecords(model) : model.plazaTrace });
  try {
    const directory = await navigator.storage.getDirectory();
    const file = await directory.getFileHandle(diagnosticFilename, { create: true });
    const writable = await file.createWritable();
    await writable.write(diagnosticsText);
    await writable.close();
    diagnosticStorage = 'origin-private-file';
  } catch { diagnosticStorage = 'memory'; }
}

async function exportPlazas(requestId) {
  try {
    if (completed !== (stageInputs.some(stage=>stage.largeParkArchitecture)?7:6) || !model?.plazaTrace || !finalSemantics) throw new Error('Complete street furniture and clearance first.');
    postMessage({ type: 'plaza-export-progress', requestId, message: 'Collecting plaza spatial data' });
    const dataset = createPlazaDataset({ city: buildingCity, before: groundPreview, after: finalSemantics,
      model, stageInputs, revision, sourceModified });
    postMessage({ type: 'plaza-export-progress', requestId, message: 'Drawing plaza contact sheets' });
    const pdf = await createPlazaPdf(dataset);
    let trace = new Blob([diagnosticsText], { type: 'application/json' });
    if (diagnosticStorage === 'origin-private-file') {
      try {
        const root = await navigator.storage.getDirectory();
        const stored = await (await root.getFileHandle(diagnosticFilename)).getFile();
        if (await stored.text() === diagnosticsText) trace = stored;
        else diagnosticStorage = 'memory';
      } catch { diagnosticStorage = 'memory'; }
    }
    const header = '# Export metadata\n\n' + 'Seed: ' + dataset.metadata.seed + '\n\n' +
      '\x60\x60\x60json\n' + JSON.stringify({ ...dataset.metadata, diagnosticStorage }, null, 2) + '\n\x60\x60\x60\n\n';
    postMessage({ type: 'plaza-export', requestId, plazaCount: dataset.plazaCount, diagnosticStorage,
      visualDiagnosticVersion: dataset.metadata.visualDiagnostics?.version,
      files: [
      { name: 'plaza-contact-sheets.pdf', blob: pdf },
      { name: 'plazas.json', blob: new Blob([JSON.stringify(dataset)], { type: 'application/json' }) },
      { name: 'plaza-generation-diagnostics.json', blob: trace },
      { name: 'plaza-algorithm.md', blob: new Blob([header, documentation], { type: 'text/markdown' }) },
      ...(finalSemantics.largeParkArchitecture?[{name:'large-park-architecture.json',blob:new Blob([JSON.stringify({schema:stageInputs.some(stage=>stage.landscapeComposition)?'chugga-large-parks/3':stageInputs.some(stage=>stage.landscapeRooms)?'chugga-large-parks/2':'chugga-large-parks/1',experimentVersion:stageInputs.some(stage=>stage.landscapeComposition)?'landscape-composition-v1':stageInputs.some(stage=>stage.landscapeRooms)?'landscape-rooms-v1':'large-park-architecture-v1',units:'meters',coordinates:{origin:[0,0],x:'right',y:'down'},sourceRevision:revision,sourceModified,seed:buildingCity.seed,world:{width:buildingCity.width,height:buildingCity.height},stageInputs,parks:finalSemantics.largeParkArchitecture})],{type:'application/json'})},
        {name:'large-park-contact-sheet.svg',blob:new Blob([createParkContactSheet(finalSemantics.largeParkArchitecture,buildingCity.seed)],{type:'image/svg+xml'})}]:[]),
    ] });
  } catch (error) { postMessage({ type: 'plaza-export-error', requestId, message: error.message }); }
}

async function exportParks(requestId){
  try{
    if(completed!==(stageInputs.some(stage=>stage.largeParkArchitecture)?7:6)||!finalSemantics||!model)throw new Error('Complete street furniture and clearance first.');
    postMessage({type:'park-export-progress',requestId,message:'Collecting park geometry and diagnostics'});
    const dataset=createParkDataset({city:buildingCity,before:groundPreview,after:finalSemantics,model,stageInputs,revision,sourceModified});
    postMessage({type:'park-export-progress',requestId,message:'Drawing park contact sheets'});
    const pdf=await createParkPdf(dataset),diagnostics=JSON.stringify(parkDiagnostics(dataset));
    const files=[
      {name:'park-contact-sheets.pdf',blob:pdf},
      {name:'parks.json',blob:new Blob([JSON.stringify(dataset)],{type:'application/json'})},
      {name:'park-generation-diagnostics.json',blob:new Blob([diagnostics],{type:'application/json'})},
      {name:'park-algorithm.md',blob:new Blob(['# Export metadata\n\n',JSON.stringify(dataset.metadata,null,2),'\n\n',parkDocumentation,'\n\n',miniParkDocumentation,'\n\n',vegetationDocumentation],{type:'text/markdown'})},
      ...dataset.parks.map(park=>({name:park.id.replace(/[^a-zA-Z0-9_-]/g,'_')+'.svg',blob:new Blob([createParkSvg(park,dataset.metadata)],{type:'image/svg+xml'})})),
    ];
    postMessage({type:'park-export',requestId,parkCount:dataset.parkCount,files});
  }catch(error){postMessage({type:'park-export-error',requestId,message:error.message});}
}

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
  if(data.type==='export-roads'&&!running){
    running=true;
    try{
      if(completed<2||!streets)throw new Error('Complete Stage 2 first.');
      postMessage({type:'road-export-progress',requestId:data.requestId,message:'Generating provisional crosswalks and traffic signals'});
      const network={schema:'chugga-road-export/1',sourceRevision:revision,sourceModified,stageInputs:stageInputs.slice(0,2),...streets.roadsExport()};
      const files=[{name:'roads.json',blob:new Blob([JSON.stringify(network)],{type:'application/json'})},
        ...(network.roadRefinement?.corridors?[{name:'corridor-atlas.svg',blob:new Blob([corridorAtlas(network.roadRefinement.corridors)],{type:'image/svg+xml'})}]:[]),
        ...(network.roadRefinement?[{name:'road-refinement-diagnostics.json',blob:new Blob([JSON.stringify({schema:'chugga-road-refinement/1',seed:network.seed,world:{width:network.width,height:network.height},sourceRevision:revision,stageInputs:network.stageInputs,...network.roadRefinement})],{type:'application/json'})},{name:'road-diagnostics.svg',blob:new Blob([createRoadSvg(network,true)],{type:'image/svg+xml'})}]:[]),
        {name:'road-network.svg',blob:new Blob([createRoadSvg(network)],{type:'image/svg+xml'})}];
      const png=await createRoadPng(network).catch(()=>null);if(png)files.push({name:'road-network.png',blob:png});
      postMessage({type:'road-export',requestId:data.requestId,roadCount:Object.values(network.roadTypes).flat().length,files});
    }catch(error){postMessage({type:'road-export-error',requestId:data.requestId,message:error.message});}
    finally{running=false;}
    return;
  }
  if(data.type==='export-parks'&&!running){
    running=true;
    try{await exportParks(data.requestId);}finally{running=false;}
    return;
  }
  if (data.type === 'export-plazas' && !running) {
    running = true;
    try { await exportPlazas(data.requestId); } finally { running = false; }
    return;
  }
  if (data.type !== 'stage' || running) return;
  const { stage, requestId } = data;
  const parkMode=!!data.largeParkArchitecture, parkStage=parkMode&&stage===3;
  const phase=parkMode&&stage>3?stage-1:stage;
  if (!engine || !Number.isInteger(stage) || stage < 1 || stage > (parkMode?7:6) || stage > completed + 1) {
    postMessage({ type: 'error', requestId, message: 'Complete the preceding checkpoints first.' });
    return;
  }
  running = true;
  completed = stage - 1;
  stageInputs = stageInputs.slice(0, stage - 1);
  finalSemantics = null;
  // A rerun releases downstream checkpoints but keeps its dependencies available.
  if (stage <= 1) { session = streetCity = null; streetSourceKey = null; }
  if (stage <= 2) streets = null;
  if (phase <= 3) buildings = buildingCity = null;
  if (phase <= 4) ground = groundPreview = null;
  if (phase <= 5) model = null;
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
      streets = createPedestrianStages(streetCity, { metricStreets: true, expandedSettings: data.streetSettings, designedPlazas: !!data.designedPlazas, composedPlazas: !!data.composedPlazas, refinedUrban: !!data.upstreamCivic, tracePlazas: !!data.upstreamCivic, architecturalPlazas: !!data.architecturalPlazas, activityPlazas: !!data.activityPlazas, miniParkAlgorithms: !!data.miniParkAlgorithms, corridorCheck:!!data.corridorCheck,surfaceIntegrity:!!data.surfaceIntegrity,roadRefinement:!!data.roadRefinement,refineParcelNetwork:data.roadRefinement?session.refineParcelNetwork:undefined, miniParkRobot:data.robot, largeParkArchitecture:parkMode,landscapeRooms:!!data.landscapeRooms,landscapeComposition:!!data.landscapeComposition });
      result = { city: streetCity, streets: streets.preview() };
    } else if (parkStage) {
      result={parkArchitecture:streets.parks(report,data.parkSettings,data.robot)};
    } else if (phase === 3) {
      buildingCity = await session.buildings(pick(data.settings, ['minArea', 'shrinkSpacing', 'chanceNoDivide', 'vacantLots']), report);
      buildings = streets.buildings(buildingCity, report, data.robot, data.parkProbabilities);
      result = { city: buildingCity, ...buildings.preview() };
    } else if (phase === 4) {
      ground = buildings.ground(report);
      groundPreview = ground.preview();
      result = { semantics: groundPreview };
    } else if (phase === 5) {
      model = ground.furniture(report, data.amenitySettings, data.robot);
      result = { semantics: { ...groundPreview, ...model.geometry } };
    } else {
      report({ message: 'Evaluating robot clearance and pedestrian connectivity' });
      finalSemantics = buildPedestrianSemantics(model, data.robot);
      result = { semantics: finalSemantics };
    }
    stageInputs.push({ stage, seed: data.seed, settings: data.settings, streetSettings: data.streetSettings,
      robot: data.robot, designedPlazas: data.designedPlazas, composedPlazas: data.composedPlazas, upstreamCivic: data.upstreamCivic, architecturalPlazas: data.architecturalPlazas,
      ...(data.corridorCheck&&{corridorCheck:true}),...(data.surfaceIntegrity&&{surfaceIntegrity:true}),...(data.roadRefinement&&{roadRefinement:true}),...(data.miniParkAlgorithms&&{miniParkAlgorithms:true,parkProbabilities:data.parkProbabilities}),...(data.activityPlazas && {activityPlazas: true, amenitySettings: data.amenitySettings}),...(parkMode&&{largeParkArchitecture:true,parkSettings:data.parkSettings}),...(data.landscapeRooms&&{landscapeRooms:true}),...(data.landscapeComposition&&{landscapeComposition:true}) });
    if (data.upstreamCivic && (phase === 5 || phase === 6)) await saveDiagnostics();
    completed = stage;
    postMessage({ type: 'checkpoint', requestId, stage, elapsed: performance.now() - started, ...result });
  } catch (error) {
    postMessage({ type: 'error', requestId, stage, message: error.message });
  } finally {
    running = false;
  }
};
