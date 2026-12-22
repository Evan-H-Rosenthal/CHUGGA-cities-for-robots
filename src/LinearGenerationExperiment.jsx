import React, { useEffect, useRef, useState } from 'react';
import { expandedDefaults, streetGenerationSettings } from './city/mapgenerator-profiles.js';
import { robotDefaults, robotFields, validRobot } from './city/semantics/robot.js';
import { MapGeneratorMap, SettingField } from './MapGeneratorExperiment.jsx';
import { PedestrianDiagnostics, semanticOverlays, StreetFurnitureLegend, PlazaDesignLegend } from './PedestrianSemanticsMap.jsx';
import { TrafficInspector } from './IntersectionTrafficOverlay.jsx';
import { selectPlazaDestination, savePlazaFiles } from './plaza-export-files.js';
import { contains } from './city/urban/geometry.js';
import { amenityDefaults } from './city/semantics/plaza-activity-settings.js';

const stages = [
  { label: 'Terrain, tensor fields, water, and parks', description: 'Establish the terrain, directional fields, waterways and major park reserves.' },
  { label: 'Streets / Big Park Paths', description: 'Trace streets and park paths, extract blocks and assign lane configurations.' },
  { label: 'Buildings / Entrances / Uses', description: 'Subdivide buildable land into footprints and assign accessible entrances and uses.' },
  { label: 'Parks / Plazas / Greenspaces', description: 'Resolve open spaces, sidewalks, fences, crossings and bridge approaches.' },
  { label: 'Street Furniture', description: 'Arrange navigation-aware street and plaza fixtures, including occupied space.' },
  { label: 'Clearance Calculation', description: 'Measure pedestrian connectivity and traversable area for the configured robot.' },
];
const minorFields = new Set(['minorSpacing', 'minorTest', 'minorLookahead', 'collideEarly', 'smallParks']);
const buildingFields = new Set(['minArea', 'shrinkSpacing', 'chanceNoDivide', 'vacantLots']);
function settingStage(key) {
  return buildingFields.has(key) ? 3 : minorFields.has(key) ? 2 : 1;
}

export default function LinearGenerationExperiment({ seed, designedPlazas = false, composedPlazas = false, upstreamCivic = false, architecturalPlazas = false, activityPlazas = false }) {
  const [fields, setFields] = useState([]);
  const [draft, setDraft] = useState(null);
  const [streetSettings, setStreetSettings] = useState(expandedDefaults);
  const [roomier, setRoomier] = useState(true);
  const [robot, setRobot] = useState(robotDefaults);
  const [amenitySettings, setAmenitySettings] = useState(amenityDefaults);
  const [checkpoints, setCheckpoints] = useState([]);
  const [running, setRunning] = useState(null);
  const [progress, setProgress] = useState({});
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState('');
  const [exportStatus, setExportStatus] = useState('');
  const exportDestination = useRef(null);
  const [overlays, setOverlays] = useState({ tensor: true, buildingUse: true });
  const [highlight, setHighlight] = useState(null);
  const [trafficSelection, setTrafficSelection] = useState(null);
  const [buildingId, setBuildingId] = useState(null);
  const worker = useRef(null);
  const defaults = useRef(null);
  const request = useRef({ id: 0 });
  const root = new URL(import.meta.env.BASE_URL + 'vendor/mapgenerator/', window.location.href).href;

  useEffect(() => {
    const instance = new Worker(new URL('./city/linear-generation.worker.js', import.meta.url), { type: 'module' });
    worker.current = instance;
    instance.onmessage = async ({ data }) => {
      if (data.type.startsWith('plaza-export')) {
        const target = exportDestination.current;
        if (!target || data.requestId !== target.requestId) return;
        if (data.type === 'plaza-export-progress') { setExporting(data.message); return; }
        try {
          if (data.type === 'plaza-export-error') throw new Error(data.message);
          setExporting('Saving plaza files');
          const saved = await savePlazaFiles(target, data.files);
          setExportStatus(data.plazaCount + ' plazas exported to ' + saved +
            (data.visualDiagnosticVersion ? ' · verified live architecture overlay included' : '') +
            (data.diagnosticStorage === 'memory' ? ' (diagnostics retained in memory; browser storage unavailable)' : ''));
        } catch (error) { setExportStatus('Plaza export failed: ' + error.message); }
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
        if (stage === 6) setOverlays(current => ({ ...current, robot: true }));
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
  const signature = stage => JSON.stringify([
    ...(stage === 1 ? [seed.trim()] : []),
    ...fields.filter(field => settingStage(field.key) === stage).map(field => settings?.[field.key]),
    ...(stage === 2 ? Object.values(streetSettings) : []),
    ...(stage === 5 && activityPlazas ? [...Object.values(amenitySettings),...Object.values(robot)] : []),
    ...(stage === 6 ? Object.values(robot) : []),
  ]);
  const validStage = stage => draft && fields.filter(field => settingStage(field.key) === stage).every(field =>
    typeof field.initial === 'boolean' || Number.isFinite(draft[field.key]) && draft[field.key] >= field.min && draft[field.key] <= field.max)
    && (stage !== 6 && !(stage === 5 && activityPlazas) || validRobot(robot));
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
    worker.current.postMessage({ type: 'stage', stage, requestId, settings, streetSettings, robot, designedPlazas, composedPlazas, upstreamCivic, architecturalPlazas, activityPlazas, amenitySettings,
      seed: stage === 1 ? seed.trim() || String(crypto.getRandomValues(new Uint32Array(1))[0]) : current?.city.seed });
  }

  const city = current?.city ? (running === 2 && progress.roads ? { ...current.city, roads: progress.roads } :
    running === 3 && progress.buildings ? { ...current.city, buildings: progress.buildings, buildingHoles: [] } : current.city) : progress.terrain;
  const semantics = current?.semantics;
  const checkpoint = { streets: current?.streets, buildings: progress.resolvedBuildings ?? current?.buildings,
    roadProgress: running === 2 && !!progress.roads, buildingProgress: running === 3 && !!progress.buildings,
    groundProgress: progress.ground, furnitureProgress: running === 5 ? progress.furniture : undefined };
  const traffic = overlays.traffic && semantics?.intersectionTraffic;
  const inspectedBuildings = semantics?.buildings ?? checkpoint.buildings;
  const selectedBuilding = inspectedBuildings?.find(building => building.id === buildingId);
  const hasClearance = completed === 6;
  const hasBuildingOverlay = overlays.buildingUse || overlays.buildingAccess;
  const showingDiagnostics = overlays.ramps || semanticOverlays.some(([key]) => overlays[key]);

  function selectOnMap(at) {
    if (traffic) {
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
    const { city, semantics, streets, buildings } = current;
    const payload = { ...city, checkpointStage: completed,
      ...(semantics ? { semantics } : { checkpoint: { streets, buildings } }) };
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'mapgenerator-checkpoint-' + completed + '.json';
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function exportPlazas() {
    if (!upstreamCivic || completed !== 6 || stale >= 0 || running || exporting) return;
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

  const overlayControl = ([key, label], enabled) => <label key={key} className="activity-control">
    <input type="checkbox" disabled={!enabled} checked={Boolean(overlays[key])}
      onChange={event => setOverlays(current => ({ ...current, [key]: event.target.checked }))} />{label}
  </label>;
  const update = (key, value) => setDraft(current => ({ ...current, [key]: value }));
  const parkingFields = [['localParking', 'Local parking per side (%)'], ['avenueParking', 'Avenue parking per side (%)'],
    ['turningFrequency', 'Turning lane frequency (%)']];
  return <section className="agent-experiment mg-experiment mg-metric-profile mg-linear-experiment">
    <div className="agent-panel">
      <div className="mg-stage-buttons" aria-label="Generation checkpoints">
        {stages.map(({ label, description }, index) => {
          const stage = index + 1;
          const status = running === stage ? 'Running' : completed >= stage ? stale >= 0 && index >= stale ? 'Out of date' : 'Complete' : 'Pending';
          return <button type="button" key={label} disabled={!canRun(stage)} onClick={() => run(stage)}
            className={status === 'Complete' ? 'mg-stage-complete' : running === stage ? 'mg-stage-active' : ''}>
            <span>{stage}. {label}</span>
            <span className="mg-stage-description">{description}</span>
            <small>{status}{status === 'Complete' && ` · ${(checkpoints[index].elapsed / 1000).toFixed(1)} s`}</small>
          </button>;
        })}
      </div>
      <div className="agent-toolbar">
        <button type="button" onClick={download} disabled={!current || !!running}>Download geometry JSON</button>
        {upstreamCivic && <button type="button" onClick={exportPlazas}
          disabled={completed !== 6 || stale >= 0 || !!running || !!exporting}>Export Plazas</button>}
        {upstreamCivic && (exporting || exportStatus) && <span role="status">{exporting || exportStatus}</span>}
        <button type="button" disabled={!draft || !!running} onClick={() => {
          setDraft(defaults.current);
          setStreetSettings(expandedDefaults);
          setAmenitySettings(amenityDefaults);
        }}>Reset layout settings</button>
        {running ? <span role="status">{progress.message}</span> : stale >= 0 ?
          <span role="status">Settings changed. Rerun step {stale + 1} before continuing.</span> :
          <span>{completed}/6 checkpoints complete</span>}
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
        {composedPlazas && overlayControl(['radialBuildable', 'Buildable radial parcels'], completed >= 2)}
        {semanticOverlays.map(([key, label]) => overlayControl([key, label],
          key === 'buildingUse' || key === 'buildingAccess' ? completed >= 3 : hasClearance))}
        {overlayControl(['ramps', 'Ramp locations'], hasClearance)}
        {overlayControl(['traffic', 'Traffic layout'], completed >= 5)}
        {upstreamCivic && overlayControl(['busRoute', 'Bus route'], completed >= 5)}
        {overlayControl(['scaleReferences', 'Scale references'], hasClearance)}
        {designedPlazas && <>
          {overlayControl(['plazaArchetypes', 'Plaza archetypes'], completed >= 5)}
          {overlayControl(['plazaZones', 'Plaza functional zones'], completed >= 5)}
          {overlayControl(['plazaCirculation', 'Reserved plaza circulation'], completed >= 5)}
          {composedPlazas && <>
            {overlayControl(['plazaAxes', 'Plaza architectural axes'], completed >= 5)}
            {overlayControl(['plazaModules', 'Furniture modules'], completed >= 5)}
            {overlayControl(['plazaComposition', 'Plaza palettes and composition scores'], completed >= 5)}
            {upstreamCivic && overlayControl(['civicSectors', 'Circular plaza sectors and tree grid'], completed >= 5)}
            {architecturalPlazas && overlayControl(['architecturalRooms', 'Rooms, shared paths, rails and bays'], completed >= 5)}
          </>}
        </>}
      </fieldset>
    </div>
    <div className="agent-map-shell">
      {error && <p role="alert">{error}</p>}
      {city && <MapGeneratorMap city={city} overlays={overlays} semantics={semantics} showingDiagnostics={hasClearance && showingDiagnostics}
        metricStreets expandedStreets checkpoint={checkpoint} onSelect={traffic || hasBuildingOverlay ? selectOnMap : undefined}
        trafficSelection={trafficSelection} furnitureHighlight={highlight} />}
      {!city && !error && <p className="mg-empty-stage">{running ? progress.message : 'Generate step 1 to begin.'}</p>}
    </div>
    <footer className="agent-status">
      {city && <div className="agent-metrics">
        <span>{city.width} × {city.height} m</span><span>Seed {city.seed}</span>
        <span>{completed >= 2 ? city.blocks.length + ' blocks' : 'Terrain'}</span>
        {designedPlazas && completed >= 2 && <span>
          {city.radialCenters?.length ?? 0} roundabouts{(city.radialCenters?.length ?? 0) < city.settings.radials ? ' / ' + city.settings.radials + ' requested' : ''}
        </span>}
        {composedPlazas && checkpoint.streets?.radialBuildable && <span>
          {checkpoint.streets.radialBuildable.blockCount} buildable radial parcels, {Math.round(checkpoint.streets.radialBuildable.area).toLocaleString()} m²
        </span>}
        {completed >= 3 && <span>{inspectedBuildings?.length ?? 0} building footprints</span>}
        {completed >= 4 && <span>{semantics?.metricRoads.stalls?.length ?? 0} street parking spaces</span>}
        {completed >= 5 && <span>{semantics?.streetFurniture.length ?? 0} furniture items</span>}
      </div>}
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
      {selectedBuilding && <div className="agent-metrics">
        <strong>Building {selectedBuilding.id} · {selectedBuilding.use} · {Math.round(selectedBuilding.area)} m²</strong>
        <span>{selectedBuilding.entrances.length} entrances</span>
        {hasClearance && <span>{selectedBuilding.entrances.filter(entrance => entrance.robotAccessible).length} robot delivery points</span>}
      </div>}
      {upstreamCivic && completed >= 5 && semantics?.busRoutes?.map(route => <div key={route.id} className="agent-metrics">
        <span>Bus loop: {Math.round(route.length).toLocaleString()} m</span><span>{route.stops.length} stops</span>
      </div>)}
      {semantics && completed >= 5 && <StreetFurnitureLegend items={semantics.streetFurniture} plazaStats={semantics.plazaFurnitureStats} highlight={highlight} onHighlight={setHighlight} />}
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
      {traffic && <TrafficInspector junctions={traffic} selection={trafficSelection} />}
      {hasClearance && showingDiagnostics && <PedestrianDiagnostics semantics={semantics} overlays={overlays} />}
      <div className="agent-metrics">
        <span><a href="https://github.com/ProbableTrain/MapGenerator">MapGenerator by ProbableTrain and contributors</a></span>
        <span><a href={new URL('COPYING.LESSER', root).href}>LGPL-3.0-only</a></span>
        <span><a href={new URL('NOTICE.md', root).href}>Notices and rebuild</a></span>
        <span><a href={new URL('source.tar.gz', root).href} download>Engine source</a></span>
      </div>
    </footer>
  </section>;
}
