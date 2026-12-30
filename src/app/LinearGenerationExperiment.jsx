import React, { useEffect, useRef, useState } from 'react';
import { settingStage, stageSignature } from '../engine/pipeline/stage-signatures.js';
import { expandedDefaults, streetGenerationSettings } from '../engine/roads/mapgenerator-profiles.js';
import { robotDefaults, robotFields, validRobot } from '../engine/pedestrian/robot.js';
import { MapGeneratorMap, SettingField } from './MapGeneratorExperiment.jsx';
import { PedestrianDiagnostics, semanticOverlays, StreetFurnitureLegend, PlazaDesignLegend } from '../viewer/PedestrianSemanticsMap.jsx';
import { selectSignalAnomaly } from '../engine/roads/signal-markers.js';
import { TrafficInspector } from '../viewer/IntersectionTrafficOverlay.jsx';
import { selectPlazaDestination, savePlazaFiles } from '../exporters/plazas/plaza-export-files.js';
import { contains } from '../engine/geometry/urban-geometry.js';
import { amenityDefaults } from '../engine/plazas/plaza-activity-settings.js';
import { parkPathDefaults, parkPathFields, validParkWidths } from '../engine/parks/large-park-settings.js';
import { createParkContactSheet } from '../exporters/parks/large-park-diagrams.js';

const legacyStages = [
  { label: 'Terrain, tensor fields, water, and parks', description: 'Establish the terrain, directional fields, waterways and major park reserves.' },
  { label: 'Streets / Big Park Paths', description: 'Trace streets and park paths, extract blocks and assign lane configurations.' },
  { label: 'Buildings / Entrances / Uses', description: 'Subdivide buildable land into footprints and assign accessible entrances and uses.' },
  { label: 'Parks / Plazas / Greenspaces', description: 'Resolve open spaces, sidewalks, fences, crossings and bridge approaches.' },
  { label: 'Street Furniture', description: 'Arrange navigation-aware street and plaza fixtures, including occupied space.' },
  { label: 'Clearance Calculation', description: 'Measure pedestrian connectivity and traversable area for the configured robot.' },
];

export default function LinearGenerationExperiment({ seed, designedPlazas = false, composedPlazas = false, upstreamCivic = false, architecturalPlazas = false, activityPlazas = false, miniParkAlgorithms = false, signalPlan=false, corridorCheck=false, surfaceIntegrity=false, roadRefinement=false, largeParkArchitecture = false, landscapeRooms = false, landscapeComposition = false, topCollapsed, bottomCollapsed, onToggleTop, onToggleBottom }) {
  const stageOf = legacy => largeParkArchitecture && legacy >= 3 ? legacy + 1 : legacy;
  const stages = largeParkArchitecture ? [legacyStages[0], {label: "Streets", description: "Establish roads and park boundaries."}, {label: "Large Parks", description: "Design facilities, entrances and hierarchical park paths."}, ...legacyStages.slice(2)] : legacyStages;
  const finalStage=stages.length;
  const [fields, setFields] = useState([]);
  const [draft, setDraft] = useState(null);
  const [streetSettings, setStreetSettings] = useState(expandedDefaults);
  const [roomier, setRoomier] = useState(true);
  const [robot, setRobot] = useState(robotDefaults);
  const [parkProbabilities,setParkProbabilities]=useState({ParkManager:33,"ProbableTrain Modified":33,Cells:34});
  const [amenitySettings, setAmenitySettings] = useState(amenityDefaults);
  const [parkSettings,setParkSettings]=useState(parkPathDefaults);
  const [checkpoints, setCheckpoints] = useState([]);
  const [running, setRunning] = useState(null);
  const [progress, setProgress] = useState({});
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState('');
  const [exportStatus, setExportStatus] = useState('');
  const exportDestination = useRef(null);
  const [overlays, setOverlays] = useState({ tensor: true, buildingUse: true, treeCanopies:true });
  const [highlight, setHighlight] = useState(null);
  const [trafficSelection, setTrafficSelection] = useState(null);
  const [buildingId, setBuildingId] = useState(null);
  const worker = useRef(null);
  const defaults = useRef(null);
  const request = useRef({ id: 0 });
  const root = new URL(import.meta.env.BASE_URL + 'vendor/mapgenerator/', window.location.href).href;

  useEffect(() => {
    const instance = new Worker(new URL('../workers/linear-generation.worker.js', import.meta.url), { type: 'module' });
    worker.current = instance;
    instance.onmessage = async ({ data }) => {
      if (data.type.startsWith('plaza-export') || data.type.startsWith('park-export') || data.type.startsWith('road-export')) {
        const parkExport=data.type.startsWith('park-export'),roadExport=data.type.startsWith('road-export');
        const target = exportDestination.current;
        if (!target || data.requestId !== target.requestId) return;
        if (data.type.endsWith('-export-progress')) { setExporting(data.message); return; }
        try {
          if (data.type.endsWith('-export-error')) throw new Error(data.message);
          setExporting(roadExport?'Saving road files':parkExport?'Saving park files':'Saving plaza files');
          const saved = await savePlazaFiles(target, data.files);
          setExportStatus((roadExport?data.roadCount+' road routes':parkExport?data.parkCount+' parks':data.plazaCount+' plazas') + ' exported to ' + saved +
            (data.visualDiagnosticVersion ? ' · verified live architecture overlay included' : '') +
            (data.diagnosticStorage === 'memory' ? ' (diagnostics retained in memory; browser storage unavailable)' : ''));
        } catch (error) { setExportStatus((roadExport?'Road':parkExport?'Park':'Plaza')+' export failed: ' + error.message); }
        finally { setExporting(''); exportDestination.current = null; }
        return;
      }
      if (data.type === 'ready') {
        setFields(data.groups.flatMap(group => group.fields));
        defaults.current = data.defaults;
        setDraft(data.defaults);
        return;
      }
      if (data.requestId !== undefined && data.requestId !== request.current.id) return;
      if (data.type === 'progress') {
        setProgress(previous => ({
          ...previous, message: data.message,
          ...(data.roads && { roads: data.roads }),
          ...(data.terrain && { terrain: data.terrain }),
          ...(data.buildings && { buildings: [...(previous.buildings ?? []), ...data.buildings] }),
          ...(data.furniture && { furniture: [...(previous.furniture ?? []), ...data.furniture] }),
          ...(data.ground && { ground: data.ground, resolvedBuildings: data.resolvedBuildings }),
        }));
      } else if (data.type === 'checkpoint') {
        const { stage, requestId, type, elapsed, ...result } = data;
        const signature = request.current.signature;
        setCheckpoints(previous => [...previous.slice(0, stage - 1), { ...previous[stage - 2], ...result, stage, elapsed, signature }]);
        if (stage === finalStage) setOverlays(current => ({ ...current, robot: true }));
        setProgress({});
        setRunning(null);
      } else if (data.type === 'error') {
        setError(data.message);
        setProgress({});
        setRunning(null);
      }
    };
    instance.onerror = event => {
      const message = event.message || 'Generation worker failed.';
      if (exportDestination.current) { setExportStatus(message); exportDestination.current = null; setExporting(''); }
      else setError(message);
      setRunning(null);
    };
    instance.postMessage({ type: 'initialize', url: new URL('engine.mjs', root).href });
    return () => instance.terminate();
  }, []);

  const settings = draft && streetGenerationSettings(draft, roomier);
  const signature = stage => stageSignature(stage, {
    seed, fields, settings, streetSettings, miniParkAlgorithms, parkProbabilities,
    activityPlazas, amenitySettings, robot, largeParkArchitecture, parkSettings, stageOf, finalStage
  });
  const validStage = stage => draft && fields.filter(field => stageOf(settingStage(field.key)) === stage).every(field =>
    typeof field.initial === 'boolean' || Number.isFinite(draft[field.key]) && draft[field.key] >= field.min && draft[field.key] <= field.max)
    && (stage !== finalStage && !(stage === stageOf(5) && activityPlazas) && !(miniParkAlgorithms && stage === stageOf(3)) || validRobot(robot))
    && (!largeParkArchitecture || stage !== 3 || validParkWidths(parkSettings)&&validRobot(robot));
  const matches = index => checkpoints[index]?.signature === signature(index + 1);
  const current = checkpoints.at(-1);
  const completed = checkpoints.length;
  const stale = checkpoints.findIndex((_, index) => !matches(index));
  function canRun(stage) {
    return !running && !exporting && validStage(stage) && stage <= completed + 1 &&
      stages.slice(0, stage - 1).every((_, index) => matches(index));
  }
  function run(stage) {
    if (!canRun(stage)) return;
    const requestId = request.current.id + 1;
    request.current = { id: requestId, signature: signature(stage) };
    setCheckpoints(previous => previous.slice(0, stage - 1));
    setRunning(stage);
    setProgress({ message: 'Starting ' + stages[stage - 1].label.toLowerCase() });
    setError('');
    setExportStatus('');
    setHighlight(null);
    setTrafficSelection(null);
    setBuildingId(null);
    if (stage === 1) setOverlays(current => ({ ...current, tensor: true, robot: false }));
    if (stage === 2) setOverlays(current => ({ ...current, tensor: false }));
    worker.current.postMessage({ type: 'stage', stage, requestId, settings, streetSettings, robot, designedPlazas, composedPlazas, upstreamCivic, architecturalPlazas, activityPlazas, miniParkAlgorithms, signalPlan, corridorCheck, surfaceIntegrity, roadRefinement, parkProbabilities, amenitySettings, largeParkArchitecture, parkSettings, landscapeRooms, landscapeComposition,
      seed: stage === 1 ? seed.trim() || String(crypto.getRandomValues(new Uint32Array(1))[0]) : current?.city.seed });
  }

  const city = current?.city ? (running === 2 && progress.roads ? { ...current.city, roads: progress.roads } :
    running === stageOf(3) && progress.buildings ? { ...current.city, buildings: progress.buildings, buildingHoles: [] } : current.city) : progress.terrain;
  const semantics = current?.semantics;
  const checkpoint = { streets: current?.streets, buildings: progress.resolvedBuildings ?? current?.buildings,
    roadProgress: running === 2 && !!progress.roads, buildingProgress: running === stageOf(3) && !!progress.buildings,
    groundProgress: progress.ground, parkArchitecture: current?.parkArchitecture, furnitureProgress: running === stageOf(5) ? progress.furniture : undefined };
  const traffic = overlays.traffic && semantics?.intersectionTraffic;
  const inspectedBuildings = semantics?.buildings ?? checkpoint.buildings;
  const selectedBuilding = inspectedBuildings?.find(building => building.id === buildingId);
  const hasClearance = completed === finalStage;
  const hasBuildingOverlay = overlays.buildingUse || overlays.buildingAccess;
  const showingDiagnostics = overlays.ramps || semanticOverlays.some(([key]) => overlays[key]);

  function selectOnMap(at) {
    if (traffic) {
      const anomaly=selectSignalAnomaly(semantics.signalPlan,[at.x,at.y]);
      if (anomaly) { setTrafficSelection(anomaly); setBuildingId(null); return; }
      const distanceTo = ([x, y]) => Math.hypot(x - at.x, y - at.y);
      let pole, junction, poleDistance = 1.6, junctionDistance = 16;
      for (const item of traffic) {
        const distance = distanceTo(item.at);
        if (distance < junctionDistance) { junction = { junctionId: item.id }; junctionDistance = distance; }
        if (distance > 28) continue;
        for (const signal of item.signals) {
          const distance = distanceTo(signal.pole);
          if (distance < poleDistance) { pole = { junctionId: item.id, poleId: signal.poleId }; poleDistance = distance; }
        }
      }
      for (const post of semantics.signalPlan?.posts ?? []) {
        if (post.role !== 'pedestrian') continue;
        const distance = distanceTo(post.pole);
        if (distance < poleDistance) {
          pole = { poleId: post.poleId };
          poleDistance = distance;
        }
      }
      setTrafficSelection(pole ?? junction ?? null);
      if (pole || junction) { setBuildingId(null); return; }
    }
    if (!hasBuildingOverlay) return;
    const inside = ring => contains(ring.map(([x, y]) => ({ x, y })), at);
    const found = inspectedBuildings?.find(({ geometry }) => {
      const [shell, ...holes] = geometry.coordinates;
      return inside(shell) && !holes.some(inside);
    });
    setBuildingId(found?.id ?? null);
  }

  function download() {
    const { city, semantics, streets, buildings, parkArchitecture } = current;
    const payload = { ...city, checkpointStage: completed,
      ...(semantics ? { semantics } : { checkpoint: { streets, buildings, parkArchitecture } }) };
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'mapgenerator-checkpoint-' + completed + '.json';
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function downloadParks() {
    const parks=current?.semantics?.largeParkArchitecture??current?.parkArchitecture;
    if(!parks)return;
    const payload={schema:landscapeComposition?'chugga-large-parks/3':landscapeRooms?'chugga-large-parks/2':'chugga-large-parks/1',experimentVersion:landscapeComposition?'landscape-composition-v1':landscapeRooms?'landscape-rooms-v1':'large-park-architecture-v1',units:'meters',coordinates:{origin:[0,0],x:'right',y:'down'},
      sourceRevision:typeof __CHUGGA_REVISION__==='undefined'?'unavailable':__CHUGGA_REVISION__,
      sourceModified:typeof __CHUGGA_SOURCE_MODIFIED__==='undefined'?null:__CHUGGA_SOURCE_MODIFIED__,seed:current.city.seed,world:{width:current.city.width,height:current.city.height},
      checkpointStage:completed,engineSettings:current.city.settings,streetSettings,parkSettings,amenitySettings,robot,parks};
    setExportStatus('');setExporting('Choose park export folder');
    try {
      const destination=await selectPlazaDestination(current.city.seed,'large-parks');
      const saved=await savePlazaFiles(destination,[{name:'large-park-architecture.json',blob:new Blob([JSON.stringify(payload)],{type:'application/json'})},
        {name:'large-park-contact-sheet.svg',blob:new Blob([createParkContactSheet(parks,current.city.seed)],{type:'image/svg+xml'})}]);
      setExportStatus(parks.length+' large parks exported to '+saved);
    }catch(error){if(error.name!=='AbortError')setExportStatus('Park export failed: '+error.message);}finally{setExporting('');}
  }

  async function exportPlazas() {
    if (!upstreamCivic || completed !== finalStage || stale >= 0 || running || exporting) return;
    setExportStatus('');
    setExporting('Choose export folder');
    try {
      const target = await selectPlazaDestination(current.city.seed);
      target.requestId = request.current.id;
      exportDestination.current = target;
      setExporting('Preparing plaza export');
      worker.current.postMessage({ type: 'export-plazas', requestId: target.requestId });
    } catch (error) {
      if (error.name !== 'AbortError') setExportStatus('Plaza export failed: ' + error.message);
      setExporting('');
    }
  }

  async function exportRoads(){
    if(completed<2||(stale>=0&&stale<2)||running||exporting)return;
    setExportStatus('');setExporting('Choose road export folder');
    try{
      const target=await selectPlazaDestination(current.city.seed,'roads');
      target.requestId=request.current.id;exportDestination.current=target;setExporting('Preparing road export');
      worker.current.postMessage({type:'export-roads',requestId:target.requestId});
    }catch(error){if(error.name!=='AbortError')setExportStatus('Road export failed: '+error.message);setExporting('');}
  }

  async function exportParks(){
    if(completed!==finalStage||stale>=0||running||exporting)return;
    setExportStatus('');setExporting('Choose park export folder');
    try{
      const target=await selectPlazaDestination(current.city.seed,'parks');
      target.requestId=request.current.id;exportDestination.current=target;setExporting('Preparing park export');
      worker.current.postMessage({type:'export-parks',requestId:target.requestId});
    }catch(error){if(error.name!=='AbortError')setExportStatus('Park export failed: '+error.message);setExporting('');}
  }

  const overlayControl = ([key, label], enabled) => <label key={key} className="activity-control">
    <input type="checkbox" disabled={!enabled} checked={Boolean(overlays[key])}
      onChange={event => setOverlays(current => ({ ...current, [key]: event.target.checked }))} />{label}
  </label>;
  const update = (key, value) => setDraft(current => ({ ...current, [key]: value }));
  const parkingFields = [['localParking', 'Local parking per side (%)'], ['avenueParking', 'Avenue parking per side (%)'],
    ['turningFrequency', 'Turning lane frequency (%)']];
  return <section className="agent-experiment mg-experiment mg-metric-profile mg-linear-experiment">
    <div className="agent-panel">
      <div className={largeParkArchitecture?"mg-stage-buttons mg-seven-stages":"mg-stage-buttons"} aria-label="Generation checkpoints">
        {stages.map(({ label, description }, index) => {
          const stage = index + 1;
          const status = running === stage ? 'Running' : completed >= stage ? stale >= 0 && index >= stale ? 'Out of date' : 'Complete' : 'Pending';
          return <button type="button" key={label} title={description} disabled={!canRun(stage)} onClick={() => run(stage)}
            className={status === 'Complete' ? 'mg-stage-complete' : running === stage ? 'mg-stage-active' : ''}>
            <span>{stage}. {label}</span>
            <span className="mg-stage-description">{description}</span>
            <small>{status}{status === 'Complete' && ` · ${(checkpoints[index].elapsed / 1000).toFixed(1)} s`}</small>
          </button>;
        })}
      </div>
      <div className="agent-toolbar">
        <button type="button" className="mg-essential-export" onClick={download} disabled={!current || !!running}>Download geometry JSON</button>
        {largeParkArchitecture&&<button type="button" className="mg-essential-export" onClick={downloadParks} disabled={completed<3||stale>=0||!!running||!!exporting}>Export Large Parks</button>}
        {upstreamCivic && <button type="button" className="mg-essential-export" onClick={exportPlazas}
          disabled={completed !== finalStage || stale >= 0 || !!running || !!exporting}>Export Plazas</button>}
        <button type="button" className="mg-essential-export" onClick={exportRoads} disabled={completed<2||(stale>=0&&stale<2)||!!running||!!exporting}>Export Roads</button>
        {upstreamCivic && <button type="button" className="mg-essential-export" onClick={exportParks} disabled={completed!==finalStage||stale>=0||!!running||!!exporting}>Export Parks</button>}
        {(exporting || exportStatus) && <span role="status">{exporting || exportStatus}</span>}
        <button type="button" disabled={!draft || !!running} onClick={() => {
          setDraft(defaults.current);
          setStreetSettings(expandedDefaults);
          setAmenitySettings(amenityDefaults);
          setParkSettings(parkPathDefaults);
        }}>Reset layout settings</button>
        {running ? <span role="status">{progress.message}</span> : stale >= 0 ?
          <span role="status">Settings changed. Rerun step {stale + 1} before continuing.</span> :
          <span>{completed}/{finalStage} checkpoints complete</span>}
      </div>
      {draft && <fieldset className="agent-fields mg-primary mg-linear-world" disabled={!!running}>
        {fields.filter(field => ['width', 'height'].includes(field.key)).map(field =>
          <SettingField key={field.key} field={field} settings={draft} onChange={update} />)}
        <label className="activity-control"><input type="checkbox" checked={roomier}
          onChange={event => setRoomier(event.target.checked)} />Roomier blocks</label>
      </fieldset>}
      {draft && <div className="mg-linear-settings">
        {[1, 2, 3].map(stage => <details key={stage} className="agent-settings">
          <summary>{stage === 1 ? 'Terrain and primary road settings' : stage === 2 ? 'Neighborhood street settings' : 'Building settings'}</summary>
          <fieldset disabled={!!running} className="agent-fields mg-settings">
            {fields.filter(field => settingStage(field.key) === stage && !['width', 'height'].includes(field.key)).map(field =>
              <SettingField key={field.key} field={field} settings={draft} onChange={update} />)}
            {stage === 2 && parkingFields.map(([key, label]) => <label key={key}>{label}
              <input type="number" min="0" max="100" step="1" value={Math.round(streetSettings[key] * 100)}
                onChange={event => setStreetSettings(current => ({ ...current, [key]: Math.max(0, Math.min(1, Number(event.target.value) / 100)) }))} />
            </label>)}
          </fieldset>
        </details>)}
        {largeParkArchitecture && <details className="agent-settings">
          <summary>Large park path widths</summary>
          <fieldset className="agent-fields mg-settings" disabled={!!running}>
            {parkPathFields.map(({key,label,min,max})=><label key={key}>{label}<input type="number" min={min} max={max} step="0.1" value={parkSettings[key]} onChange={event=>setParkSettings(current=>({...current,[key]:Number(event.target.value)}))} /></label>)}
          </fieldset>
        </details>}
        {miniParkAlgorithms && <details className="agent-settings"><summary>Mini-park style probabilities</summary>
          <fieldset disabled={!!running} className="agent-fields mg-settings">
            {Object.entries(parkProbabilities).map(([style,value])=><label key={style}>{style}<input type="number" min="0" max="100" step="1" value={value} onChange={e=>setParkProbabilities(old=>({...old,[style]:Math.max(0,Math.min(100,Number(e.target.value)))}))}/></label>)}
          </fieldset><small>Relative weights among suitable mini-park styles. ParkManager is the fallback if no weighted style fits.</small>
        </details>}
        {activityPlazas && <details className="agent-settings">
          <summary>Plaza amenity goals (% of ordinary plazas)</summary>
          <fieldset disabled={!!running} className="agent-fields mg-settings">
            {Object.entries({social:'Public seating',cart:'Food carts',newsstand:'Newsstands',kiosk:'Kiosks',fountain:'Fountains',sculpture:'Sculptures'}).map(([key,label])=><label key={key}>{label}
              <input type="number" min="0" max="100" step="1" value={amenitySettings[key]} onChange={event=>setAmenitySettings(current=>({...current,[key]:Math.max(0,Math.min(100,Number(event.target.value)))}))} />
            </label>)}
          </fieldset>
        </details>}
        <details className="agent-settings">
          <summary>Robot dimensions and buffer</summary>
          <fieldset disabled={!!running} className="agent-fields mg-settings">
            {robotFields.map(({ key, label, min, max }) => <label key={key}>{label}
              <input type="number" min={min} max={max} step="0.001" value={robot[key]}
                onChange={event => setRobot(current => ({ ...current, [key]: event.target.value === '' ? '' : Number(event.target.value) }))} />
            </label>)}
          </fieldset>
        </details>
      </div>}
      <fieldset className="agent-fields mg-overlays">
        <legend>Map overlays</legend>
        {overlayControl(['tensor', 'Tensor fields'], completed >= 1)}
        {upstreamCivic && overlayControl(['civicDiagnostics', 'Civic street diagnostics'], completed >= 1)}
        {overlayControl(['blocks', 'Blocks'], completed >= 2)}
        {largeParkArchitecture && overlayControl(['largeParkDiagnostics','Large park routes and destinations'],completed>=3)}
        {(landscapeRooms||landscapeComposition) && overlayControl(['landscapeRooms',landscapeComposition?'Landscape composition':'Landscape room boundaries'],completed>=3)}
        {largeParkArchitecture && overlayControl(['largeParkRejected','Rejected park candidates'],completed>=3)}
        {composedPlazas && overlayControl(['radialBuildable', 'Buildable radial parcels'], completed >= 2)}
        {overlayControl(["treeCanopies","Tree canopies"],completed>=stageOf(5))}
        {roadRefinement&&overlayControl(["roadRefinement","Road diagnostics"],completed>=2)}
        {semanticOverlays.map(([key, label]) => overlayControl([key, label],
          key === 'buildingUse' || key === 'buildingAccess' ? completed >= stageOf(3) : hasClearance))}
        {overlayControl(['ramps', 'Ramp locations'], hasClearance)}
        {overlayControl(['traffic', 'Traffic layout'], completed >= stageOf(5))}
        {upstreamCivic && overlayControl(['busRoute', 'Bus route'], completed >= stageOf(5))}
        {overlayControl(['scaleReferences', 'Scale references'], hasClearance)}
        {designedPlazas && <>
          {overlayControl(['plazaArchetypes', 'Plaza archetypes'], completed >= stageOf(5))}
          {overlayControl(['plazaZones', 'Plaza functional zones'], completed >= stageOf(5))}
          {overlayControl(['plazaCirculation', 'Reserved plaza circulation'], completed >= stageOf(5))}
          {composedPlazas && <>
            {overlayControl(['plazaAxes', 'Plaza architectural axes'], completed >= stageOf(5))}
            {overlayControl(['plazaModules', 'Furniture modules'], completed >= stageOf(5))}
            {overlayControl(['plazaComposition', 'Plaza palettes and composition scores'], completed >= stageOf(5))}
            {upstreamCivic && overlayControl(['civicSectors', 'Circular plaza sectors and tree grid'], completed >= stageOf(5))}
            {architecturalPlazas && overlayControl(['architecturalRooms', 'Rooms, shared paths, rails and bays'], completed >= stageOf(5))}
          </>}
        </>}
      </fieldset>
      <button className="mg-panel-tab" type="button" aria-expanded={!topCollapsed} onClick={onToggleTop}>{topCollapsed ? "Expand top panel" : "Collapse top panel"}</button>
    </div>
    <div className="agent-map-shell">
      {error && <p role="alert">{error}</p>}
      {city && <MapGeneratorMap city={city} overlays={overlays} semantics={semantics} showingDiagnostics={hasClearance && showingDiagnostics}
        metricStreets expandedStreets checkpoint={checkpoint} onSelect={traffic || hasBuildingOverlay ? selectOnMap : undefined}
        trafficSelection={trafficSelection} furnitureHighlight={highlight} />}
      {!city && !error && <p className="mg-empty-stage">{running ? progress.message : 'Generate step 1 to begin.'}</p>}
    </div>
    <footer className="agent-status">
      <div className="agent-metrics mg-compact-feature">
        {city && <span>Seed {city.seed}</span>}
        {selectedBuilding && <span>Building {selectedBuilding.id}</span>}
        {traffic && trafficSelection && <span>Junction {trafficSelection.junctionId}{trafficSelection.poleId != null ? ' · Pole '+trafficSelection.poleId : ''}</span>}
      </div>
      {city && <div className="agent-metrics">
        <span>{city.width} × {city.height} m</span><span>Seed {city.seed}</span>
        <span>{completed >= 2 ? city.blocks.length + ' blocks' : 'Terrain'}</span>
        {designedPlazas && completed >= 2 && <span>
          {city.radialCenters?.length ?? 0} roundabouts{(city.radialCenters?.length ?? 0) < city.settings.radials ? ' / ' + city.settings.radials + ' requested' : ''}
        </span>}
        {composedPlazas && checkpoint.streets?.radialBuildable && <span>
          {checkpoint.streets.radialBuildable.blockCount} buildable radial parcels, {Math.round(checkpoint.streets.radialBuildable.area).toLocaleString()} m²
        </span>}
        {completed >= stageOf(3) && <span>{inspectedBuildings?.length ?? 0} building footprints</span>}
        {completed >= stageOf(4) && <span>{semantics?.metricRoads.stalls?.length ?? 0} street parking spaces</span>}
        {completed >= stageOf(5) && <span>{semantics?.streetFurniture.length ?? 0} furniture items</span>}
      </div>}
      {roadRefinement&&checkpoint.streets?.roadRefinement&&<details className="mg-geometry-checks" open={overlays.roadRefinement||undefined}>
        <summary>Road refinement · {checkpoint.streets.roadRefinement.repairs.length} repairs</summary>
        <div className="agent-metrics">
          {Object.entries(checkpoint.streets.roadRefinement.before.counts).map(([key,count])=><span key={key}>{key.replace(/([A-Z])/g,' $1')}: {count} → {checkpoint.streets.roadRefinement.after.counts[key]}</span>)}
          {checkpoint.streets.roadRefinement.corridors&&<span>Corridor patches: {checkpoint.streets.roadRefinement.corridors.before.conflicts.length} to {checkpoint.streets.roadRefinement.corridors.after.conflicts.length}</span>}
          {checkpoint.streets.roadRefinement.surface&&<span>Surface � {checkpoint.streets.roadRefinement.surface.seamFailures} seam failures � {checkpoint.streets.roadRefinement.surface.issues.length} flags</span>}
          <span>Connected components: {checkpoint.streets.roadRefinement.before.components} → {checkpoint.streets.roadRefinement.after.components}</span>
          <span>Minimum junction gap: {checkpoint.streets.roadRefinement.before.minimumSpacing?.toFixed(2)??'—'} → {checkpoint.streets.roadRefinement.after.minimumSpacing?.toFixed(2)??'—'} m</span>
          <span>Minimum approach angle: {checkpoint.streets.roadRefinement.before.minimumApproachAngle?.toFixed(1)??'—'} → {checkpoint.streets.roadRefinement.after.minimumApproachAngle?.toFixed(1)??'—'}°</span>
          <span>Red: unresolved junction envelope overlap · Amber: acute approach · Blue: repair</span>
        </div>
      </details>}
      {upstreamCivic && checkpoint.streets?.civicDiagnostics && <details className="mg-geometry-checks" open={overlays.civicDiagnostics || undefined}>
        <summary>Civic street diagnostics</summary>
        <div className="agent-metrics">
          <span>{checkpoint.streets.civicDiagnostics.connectedPortals}/{checkpoint.streets.civicDiagnostics.reservedPortals} planned approaches connected</span>
          <span>{checkpoint.streets.civicDiagnostics.additionalJunctions} additional junctions</span>
          <span>{checkpoint.streets.civicDiagnostics.disconnectedRoads.length} disconnected groups</span>
          <span>{checkpoint.streets.civicDiagnostics.dangling.length} dangling endpoints</span>
          <span>{checkpoint.streets.civicDiagnostics.fragments.length} short fragments</span>
          <span>{checkpoint.streets.civicDiagnostics.invalidJunctions.length} junction issues</span>
          <span>{checkpoint.streets.civicDiagnostics.surfaceOverlaps.length} surface overlaps ({Math.round(checkpoint.streets.civicDiagnostics.surfaceOverlaps.reduce((sum, overlap) => sum + overlap.area, 0))} m2)</span>
          <span>{checkpoint.streets.civicDiagnostics.uncoveredCenterlines.length} uncovered centerlines</span>
          <span>{checkpoint.streets.civicDiagnostics.trimmedTails} trimmed tails</span>
          <span>{checkpoint.streets.civicDiagnostics.tightApproaches.length} tight approach curves</span>
          <span>{Math.round(Math.max(0, ...checkpoint.streets.civicDiagnostics.approaches.map(a => a.maxTurn)))} deg max sampled approach turn</span>
          {checkpoint.streets.civicDiagnostics.approaches.some(a => a.minRadius !== null) && <span>
            {Math.min(...checkpoint.streets.civicDiagnostics.approaches.map(a => a.minRadius ?? Infinity)).toFixed(1)} m minimum sampled curve radius
          </span>}
        </div>
        {overlays.civicDiagnostics && <div className="agent-metrics"><span>Red: junction issue or overlap</span>
          <span>Orange: dangling endpoint, fragment or tight curve</span><span>Purple: disconnected group</span><span>Blue: reserved approach</span>
          <span>Green: validated approach curve</span></div>}
      </details>}
      {largeParkArchitecture && (semantics?.largeParkArchitecture??checkpoint.parkArchitecture) && <details className="mg-geometry-checks">
        <summary>Large park architecture diagnostics</summary>
        <div className="agent-metrics"><span>Gold: kiosk courts</span><span>Teal: sports</span><span>Peach: playgrounds</span><span>Grey: buildings</span><span>Blue: water</span></div>
        {!(semantics?.largeParkArchitecture??checkpoint.parkArchitecture).length&&<span>No ordinary large park reserves in this city.</span>}
        {overlays.largeParkDiagnostics&&<div className="agent-metrics"><span>Blue: primary paths and robot-center area</span><span>Orange: secondary paths</span><span>Green: gates</span><span>Gold: interaction regions</span><span>Red: inaccessible or rejected sites</span></div>}
        {(semantics?.largeParkArchitecture??checkpoint.parkArchitecture).map(park=><div key={park.id} className="agent-metrics">
          <strong>{park.id} · {park.program}</strong><span>{park.statistics.facilityCount} facilities</span><span>{park.entrances.length} gates</span>
          <span>{Math.round(park.statistics.lawnArea)} m² lawn</span><span>{Math.round(Object.values(park.statistics.pathLengths).reduce((a,b)=>a+b,0))} m paths</span>
          {Object.entries(park.statistics.pathLengths).filter(([,length])=>length>0).map(([kind,length])=><span key={kind}>{Math.round(length)} m {kind}</span>)}
          <span>{park.omissions.length} omitted proposals</span><span>{(park.validation.finalDisconnectedEntrances??park.validation.unconnectedEntrances).length} disconnected gates</span>
          <span>{(park.validation.finalInaccessibleDestinations??park.validation.unconnectedDestinations).length} inaccessible destinations</span>
          <span>{park.validation.graphComponents} graph components</span><span>{park.validation.finalUncoveredGraphEdges??park.validation.uncoveredGraphEdges} uncovered graph edges</span>
          {park.landscape&&<><span>{(park.layoutDiagnostics.canopyShare*100).toFixed(0)}% canopy mass</span><span>{Math.round(park.layoutDiagnostics.pathDensityPerHectare)} m/ha path density</span><span>{park.activityCenters.length} activity centers</span><span>{park.composition.candidates.filter(candidate=>candidate.accepted).length}/{park.composition.candidates.length} valid plans</span><span>{(park.layoutDiagnostics.parallelPathShare*100).toFixed(0)}% parallel path samples</span></>}
          {park.layoutDiagnostics&&<>{park.rooms&&<span>{park.rooms.length} landscape rooms</span>}<span>{park.loops.length} connected landscape circuits</span><span>{(park.layoutDiagnostics.majorNearBoundaryShare*100).toFixed(0)}% major routes within 12 m of boundary</span></>}
          {[...new Set(park.omissions.map(omission=>omission.reason))].map(reason=><span key={reason}>{park.omissions.filter(omission=>omission.reason===reason).length} {reason.replaceAll('-',' ')}</span>)}
        </div>)}
      </details>}
      {selectedBuilding && <div className="agent-metrics">
        <strong>Building {selectedBuilding.id} · {selectedBuilding.use} · {Math.round(selectedBuilding.area)} m²</strong>
        <span>{selectedBuilding.entrances.length} entrances</span>
        {hasClearance && <span>{selectedBuilding.entrances.filter(entrance => entrance.robotAccessible).length} robot delivery points</span>}
      </div>}
      {upstreamCivic && completed >= stageOf(5) && semantics?.busRoutes?.map(route => <div key={route.id} className="agent-metrics">
        <span>Bus loop: {Math.round(route.length).toLocaleString()} m</span><span>{route.stops.length} stops</span>
      </div>)}
      {semantics && completed >= stageOf(5) && <StreetFurnitureLegend items={semantics.streetFurniture} plazaStats={semantics.plazaFurnitureStats} highlight={highlight} onHighlight={setHighlight} />}
      {designedPlazas && semantics?.plazaDesigns && <PlazaDesignLegend overlays={overlays} />}
      {overlays.architecturalRooms && <div className="agent-metrics">
        <span>Dashed purple: rooms</span><span>Blue: shared routes</span><span>Orange: rails</span>
        <span>Green: installed bays / gathering areas</span><span>Red circles: omitted bays</span>
        {activityPlazas && <><span>Pink: vendor / landmark pads</span><span>Ochre: table patches</span><span>Teal: supporting amenities</span><span>Pink circles: vendor approach targets</span></>}
      </div>}
      {activityPlazas && semantics?.plazaAmenityAllocation && <details className="mg-geometry-checks">
        <summary>Citywide plaza amenity goals</summary>
        {Object.entries(semantics.plazaAmenityAllocation.goals).map(([kind,goal])=><div key={kind} className="agent-metrics">
          <strong>{kind==='social'?'Public table seating':kind==='cart'?'Food carts':kind}</strong>
          <span>{goal.installed.length} plazas furnished / {goal.target} requested</span>
          <span>{goal.screenedSites} screened sites</span><span>{goal.shortfall} below goal</span>
        </div>)}
      </details>}
      {upstreamCivic && semantics?.plazaFurnitureStats?.some(plaza => plaza.civic) && <details className="mg-geometry-checks">
        <summary>Circular civic plaza composition checks</summary>
        {overlays.civicSectors && <div className="agent-metrics"><span>Green dots: installed tree stations</span><span>Dashed brown dots: omitted stations</span></div>}
        {semantics.plazaFurnitureStats.filter(plaza => plaza.civic).map(plaza => <div key={plaza.plazaId} className="agent-metrics">
          <strong>Plaza {plaza.plazaId}</strong>
          <span>{plaza.treeCount}/{plaza.gridStations} tree stations</span>
          <span>{plaza.itemCount} fixtures</span>
          <span>{plaza.radialAccessCount} radial corridors for {plaza.gateCount} gates and {plaza.landingCount} crossing landings</span>
          <span>{(plaza.coverage * 100).toFixed(1)}% footprint, {(plaza.operatingCoverage * 100).toFixed(1)}% occupied-use coverage</span>
          <span>{plaza.audit.proposalsTested} placement checks</span>
          {Object.entries(plaza.audit.rejections).sort((a, b) => b[1] - a[1]).map(([reason, count]) =>
            <span key={reason}>{count} {reason.replaceAll('-', ' ')}</span>)}
        </div>)}
      </details>}
      {traffic && <TrafficInspector plan={semantics.signalPlan} junctions={traffic} selection={trafficSelection} onSelect={setTrafficSelection} />}
      {hasClearance && showingDiagnostics && <PedestrianDiagnostics semantics={semantics} overlays={overlays} />}
      {miniParkAlgorithms && semantics?.largeParkVegetation?.length>0 && <details className="mg-geometry-checks"><summary>Large park vegetation and furniture</summary>{semantics.largeParkVegetation.map(p=><div key={p.id}>{p.id} · {p.count} trees · {Object.entries(p.furnitureCounts??{}).map(([k,v])=>k+" "+v).join(", ")} · {Math.round(p.coverage*100)}% canopy · {Object.entries(p.archetypes).map(([k,v])=>k+" "+v).join(", ")} · trunks {p.trunkDiameterRange.map(v=>v.toFixed(2)).join("–")} m · {Object.values(p.rejections).reduce((a,b)=>a+b,0)} rejected</div>)}</details>}
      {miniParkAlgorithms && semantics?.miniParkPlans && <details className="mg-geometry-checks"><summary>Mini-parks · {semantics.miniParkPlans.length}</summary>
        {semantics.miniParkPlans.map(park=><div key={park.id}>{park.id} · {park.algorithm} · {Math.round(park.area)} m² · {park.entrances.length} entrances · {park.furnitureCount??0} fixtures{park.vegetation && <> · {park.vegetation.count} trees · {Math.round(park.vegetation.coverage*100)}% landscape canopy · {Object.entries(park.vegetation.archetypes).map(([k,v])=>k+" "+v).join(", ")} · trunks {park.vegetation.trunkDiameterRange.map(v=>v.toFixed(2)).join("–")} m · {Object.values(park.vegetation.rejections).reduce((a,b)=>a+b,0)} rejected</>}{hasClearance && ` · ${park.entrances.filter(g=>g.robotAccessible).length} accessible · ${park.destinations.filter(d=>d.robotAccessible).length}/${park.destinations.length} destinations`}</div>)}
        <div>Green lawn and canopy · pale paths and terraces · blue commercial building · ochre playground · teal water · violet pickup/dropoff · orange gates. Furniture uses the shared legend.</div>
      </details>}
      <div className="agent-metrics mg-footer-links">
        {miniParkAlgorithms && <><span><a href="https://github.com/tomkpunkt/ParkManager">ParkManager inspiration</a></span><span><a href="https://github.com/ProbableTrain/MapGenerator/blob/master/docs/algorithmoverview.md">Tensor field methodology</a></span><span><a href="https://www.cg.tuwien.ac.at/research/publications/2018/VASILJEVS-2018-PMPL/">Vasiljevs (2018) · Cells</a></span></>}
        <span><a href="https://github.com/ProbableTrain/MapGenerator">MapGenerator by ProbableTrain and contributors</a></span>
        <span><a href={new URL('COPYING.LESSER', root).href}>LGPL-3.0-only</a></span>
        <span><a href={new URL('NOTICE.md', root).href}>Notices and rebuild</a></span>
        <span><a href={new URL('source.tar.gz', root).href} download>Engine source</a></span>
      </div>
      <button className="mg-panel-tab" type="button" aria-expanded={!bottomCollapsed} onClick={onToggleBottom}>{bottomCollapsed ? "Expand bottom panel" : "Collapse bottom panel"}</button>
    </footer>
  </section>;
}
