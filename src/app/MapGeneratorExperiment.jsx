import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Footprint } from '../viewer/Footprint.jsx';
import { LargeParkMap } from '../viewer/LargeParkMap.jsx';
import { MapViewport } from '../viewer/StreetViewport.jsx';
import { BuildingOverlays, CityGroundFeatures, geometryPath, PedestrianDiagnostics, PedestrianOverlays, semanticOverlays, StreetFurniture, StreetFurnitureLegend, PlazaDesignOverlay } from '../viewer/PedestrianSemanticsMap.jsx';
import { selectSignalAnomaly } from '../engine/roads/signal-markers.js';
import { IntersectionTrafficOverlay, TrafficInspector } from '../viewer/IntersectionTrafficOverlay.jsx';
import { expandedDefaults, lanesPerDirection, metricRoadWidths, originalRoadWidths, streetGenerationSettings } from '../engine/roads/mapgenerator-profiles.js';
import { ScaleReferences } from '../viewer/ScaleReferences.jsx';
import { contains } from '../engine/geometry/urban-geometry.js';
import { robotDefaults, robotFields, validRobot } from '../engine/pedestrian/robot.js';

const primary = [
  ['width', 'Width (m)'], ['height', 'Height (m)'], ['minorSpacing', 'Local street spacing (m)'],
  ['radials', 'Radial districts'], ['bigParks', 'Large parks'],
  ['chanceNoDivide', 'Prefer single buildings (%)'], ['vacantLots', 'Empty lots (%)'], ['water', 'Coast and river'],
];
const primaryKeys = new Set(primary.map(([key]) => key));
const percent = new Set(['chanceNoDivide', 'vacantLots', 'collideEarly']);
const extraOverlays = [
  ['ramps', 'Ramp locations'], ['tensor', 'Tensor fields'], ['blocks', 'Block outlines'], ['roads', 'Road hierarchy legend'],
];
const roadKinds = Object.keys(originalRoadWidths);
const coord = ({ x, y }) => x.toFixed(3) + ' ' + y.toFixed(3);
const line = points => points.length ? 'M' + points.map(coord).join('L') : '';
const rings = polygons => polygons.filter(p => p.length >= 3).map(p => line(p) + 'Z').join('');
const areas = (shells, holes) => shells.map((shell, i) => rings([shell, ...(holes?.[i] ?? [])])).join('');

export function SettingField({ field, settings, onChange, label = field.label }) {
  const { key, initial, min, max, step } = field;
  const multiplier = percent.has(key) ? 100 : 1;
  return typeof initial === 'boolean'
    ? <label className="activity-control"><input type="checkbox" checked={settings[key]}
      onChange={e => onChange(key, e.target.checked)} />{label}</label>
    : <label>{label}{multiplier > 1 && !label.endsWith('(%)') && ' (%)'}
      <input type="number" min={min * multiplier} max={max * multiplier} step={step * multiplier}
        value={settings[key] === '' ? '' : Number((settings[key] * multiplier).toFixed(4))}
        onChange={e => onChange(key, e.target.value === '' ? '' : Number(e.target.value) / multiplier)} />
    </label>;
}

function MetricRoads({ layout, median, trees, vegetation, crossings, crossingSurface, showCanopies=true }) {
  const clip = useId();
  const crossingClip = useId();
  const paths = useMemo(() => ({
    pavement: geometryPath(layout.pavement), interior: geometryPath(layout.interior),
    colors: Object.entries(layout.byKind).map(([kind, shape]) => [kind, geometryPath(shape)]),
    center: geometryPath(layout.markings.center),
    separators: geometryPath(layout.markings.separators),
    oneWayArrows: geometryPath(layout.markings.oneWayArrows),
    turnArrows: layout.markings.turns ? geometryPath(layout.markings.turns) : '',
    parking: (layout.stalls ?? []).map(stall => geometryPath(stall.geometry)).join(''),
    median: geometryPath(median),
    canopies: vegetation ? vegetation.map(tree=>geometryPath(tree.canopyGeometry)).join("") : trees.map(([x, y]) => `M${x-1.65} ${y}a1.65 1.65 0 1 0 3.3 0a1.65 1.65 0 1 0 -3.3 0Z`).join(''),
    trunks: vegetation ? vegetation.map(tree=>geometryPath(tree.trunkGeometry)).join("") : trees.map(([x, y]) => `M${x-0.2} ${y}a0.2 0.2 0 1 0 0.4 0a0.2 0.2 0 1 0 -0.4 0Z`).join(''),
  }), [layout, median, trees, vegetation]);
  const zebra = useMemo(() => {
    const stripes = new Map();
    let scrambles = '';
    for (const { kind, ends, width, geometry } of crossings) {
      if (kind === 'scramble') {
        scrambles += geometryPath(geometry);
        continue;
      }
      const centerline = line(ends.map(({ curb: [x, y] }) => ({ x, y })));
      stripes.set(width, (stripes.get(width) ?? '') + centerline);
    }
    return { stripes: [...stripes], scrambles, clip: geometryPath(crossingSurface) };
  }, [crossings, crossingSurface]);
  return <>
    <path className="mg-metric-pavement" fillRule="evenodd" d={paths.pavement} />
    <clipPath id={clip}><path d={paths.interior} clipRule="evenodd" /></clipPath>
    <g clipPath={'url(#' + clip + ')'}>
      {paths.colors.map(([kind, d]) => <path key={kind} className={'mg-metric-' + kind} fillRule="evenodd" d={d} />)}
      <path className="mg-centerline" d={paths.center} />
      <path className="mg-lane-divider mg-lane-divider-edge" d={paths.separators} />
      <path className="mg-lane-divider" d={paths.separators} />
      <path className="mg-oneway-arrow" d={paths.oneWayArrows} />
      {paths.turnArrows && <path className="mg-oneway-arrow" d={paths.turnArrows} />}
      {paths.parking && <path className="mg-street-parking-stalls" fillRule="evenodd" d={paths.parking} />}
    </g>
    <Footprint className="mg-median" d={paths.median} />
    {showCanopies&&<path className="mg-tree-canopy" d={paths.canopies} />}
    <path className="mg-median-tree" d={paths.trunks} />
    <Footprint className="mg-scramble" d={zebra.scrambles} />
    <clipPath id={crossingClip}><path d={zebra.clip} clipRule="evenodd" /></clipPath>
    <g clipPath={`url(#${crossingClip})`}>
      {zebra.stripes.map(([width, d]) => <path key={width} className="mg-zebra" d={d} strokeWidth={width} />)}
    </g>
  </>;
}

export function MapGeneratorMap({ city, overlays, semantics, showingDiagnostics, onSelect, furnitureHighlight, metricStreets, expandedStreets, trafficSelection, checkpoint }) {
  const minorMask = useId();
  const minorExclusion = useMemo(() =>
    semantics ? geometryPath(semantics.minorRoadExclusion) : '', [semantics]);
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
      field, sea: rings([city.water.sea]), river: rings([city.water.river]),
      parks: rings([...city.parks.large, ...city.parks.small]), blocks: areas(city.blocks, city.blockHoles),
      buildings: areas(city.buildings, city.buildingHoles),
      roads: Object.fromEntries(roadKinds.map(kind => [kind, city.roads[kind].map(line).join('')])),
    };
  }, [city]);
  const previewBuildings = checkpoint?.buildings;
  const buildingFootprints = useMemo(() => semantics ? semantics.buildings.map(building => geometryPath(building.geometry)).join('') :
    previewBuildings ? previewBuildings.map(building => geometryPath(building.geometry)).join('') :
    metricStreets && !checkpoint?.buildingProgress ? '' : paths.buildings,
    [semantics, previewBuildings, paths.buildings, metricStreets, checkpoint?.buildingProgress]);
  const bridgeDecks = useMemo(() => semantics ? geometryPath(semantics.watersideWalkways ?? semantics.bridgeDecks) : '', [semantics]);
  const roadStyles = Object.entries(metricStreets ? metricRoadWidths : originalRoadWidths);
  const mask = minorExclusion ? 'url(#' + minorMask + ')' : undefined;
  return <MapViewport key={city.width + 'x' + city.height} width={city.width} height={city.height} mode="mapgenerator" baseline onSelect={onSelect} maxZoom={48} metricScale={expandedStreets}>
    {mask && <defs>
      <mask id={minorMask} maskUnits="userSpaceOnUse" x="0" y="0" width={city.width} height={city.height}>
        <rect width={city.width} height={city.height} fill="white" />
        <path d={minorExclusion} fillRule="evenodd" style={{ fill: 'black' }} />
      </mask>
    </defs>}
    <path className="mg-water" d={paths.sea} />
    {!semantics && <path className="mg-parks" d={paths.parks} />}
    <path className="mg-water" d={paths.river} />
    {semantics && <CityGroundFeatures semantics={semantics} showAllParkPaths={metricStreets} />}
    {!semantics && checkpoint?.streets?.radialPlazas && <Footprint className="mg-plaza" d={geometryPath(checkpoint.streets.radialPlazas)} />}
    {!semantics && checkpoint?.streets && <Footprint className="mg-small-park-path" d={geometryPath(checkpoint.streets.bigParkPaths)} />}
    {!semantics && checkpoint?.groundProgress && <>
      <path className="mg-parks" d={geometryPath(checkpoint.groundProgress.parks)} fillRule="evenodd" />
      <Footprint className="mg-small-park-path" d={geometryPath(checkpoint.groundProgress.paths)} />
      <path className="mg-vacant-lot" d={geometryPath(checkpoint.groundProgress.fenced)} fillRule="evenodd" />
      <path className="mg-plaza" d={geometryPath(checkpoint.groundProgress.plazas)} fillRule="evenodd" />
      <path className="mg-greenspace" d={geometryPath(checkpoint.groundProgress.greenspaces)} fillRule="evenodd" />
    </>}
    {semantics?.miniParkPlans?.map(park=><g key={park.id} pointerEvents="none">
      <title>{park.algorithm} · {park.id}</title>
      {park.facilities.map(f=><g key={f.id}>
        {f.kind==='restaurant' && <Footprint className="mg-mini-restaurant" d={geometryPath(f.restricted)} />}
        {f.kind==='playground' && <Footprint className="mg-mini-playground" d={geometryPath(f.restricted)} />}
        {f.kind==='water' && <Footprint className="mg-water" d={geometryPath(f.restricted)} />}
      </g>)}
      {!semantics.connectivity && park.entrances.map(g=><circle key={g.id} cx={g.threshold[0]} cy={g.threshold[1]} r=".48" fill="#e68a39"/>)}
    </g>)}
    <LargeParkMap parks={semantics?.largeParkArchitecture??checkpoint?.parkArchitecture} diagnostics={overlays.largeParkDiagnostics} rejected={overlays.largeParkRejected} roomBoundaries={overlays.landscapeRooms} />
    <Footprint className="mg-buildings" d={buildingFootprints} />
    {metricStreets && semantics?.metricRoads ? <MetricRoads layout={semantics.metricRoads} median={semantics.surfaces.median}
      trees={semantics.medianTrees} vegetation={semantics.medianVegetation} showCanopies={overlays.treeCanopies!==false} crossings={semantics.crossings} crossingSurface={semantics.surfaces.crossing} /> :
      metricStreets && checkpoint?.streets?.layout ? <MetricRoads layout={checkpoint.streets.layout}
        median={checkpoint.streets.median} trees={[]} crossings={[]} crossingSurface={{ type: 'Polygon', coordinates: [] }} /> :
      metricStreets && checkpoint?.streets ? Object.entries(checkpoint.streets.byKind).map(([kind, shape]) =>
        <Footprint key={kind} className={'mg-metric-' + kind + ' mg-preview-road'} d={geometryPath(shape)} />) :
      (!metricStreets || checkpoint?.roadProgress) && <>
      {roadStyles.map(([kind, width]) =>
        <path key={kind} className="mg-outline" d={paths.roads[kind]} mask={kind === 'minor' ? mask : undefined} strokeWidth={width} />)}
      {roadStyles.map(([kind, width]) =>
        <path key={kind} className={'mg-road mg-' + kind} d={paths.roads[kind]} mask={kind === 'minor' ? mask : undefined} strokeWidth={width - 0.65} />)}
    </>}
    {bridgeDecks && <Footprint className="mg-bridge-deck" d={bridgeDecks} />}
    {metricStreets && semantics?.parkingLots.map(lot => <g key={lot.id}>
      <path className="mg-driveway" fillRule="evenodd" d={geometryPath(lot.driveway.crossing)} />
      <path className="mg-parking-lane" d={line(lot.driveway.centerline.map(([x, y]) => ({ x, y })))} />
    </g>)}
    {overlays.radialBuildable && checkpoint?.streets?.radialBuildable && <Footprint className="mg-radial-buildable"
      d={geometryPath(checkpoint.streets.radialBuildable.geometry)} />}
    {overlays.civicDiagnostics && city.civicReservations?.map((reservation, index) => <g key={index} pointerEvents="none">
      <path className="mg-civic-reservation" d={rings([reservation.transition ?? reservation.reservation])} />
      {!checkpoint?.streets && reservation.plaza && <Footprint className="mg-plaza" d={geometryPath(reservation.plaza)} />}
      {!checkpoint?.streets && reservation.circularRoad && <path className="mg-civic-portal" d={line(reservation.circularRoad)} />}
      {reservation.portals.map(({ node, tip }, i) => <path key={i} className="mg-civic-portal"
        d={line([node, tip])} />)}
    </g>)}
    {overlays.roadRefinement && checkpoint?.streets?.roadRefinement && <g pointerEvents="none">
      {checkpoint.streets.roadRefinement.corridors?.after.conflicts.map((c,i)=><path key={'conflict-'+i} d={geometryPath(c.geometry)} fill={c.kind==='clearance'?'#ffb300':'#da1649'} fillOpacity=".8" stroke="#5a1027" strokeWidth=".18"><title>{c.kind} / {c.roads.join(' / ')} / {c.area.toFixed(2)} m2</title></path>)}
      {checkpoint.streets.roadRefinement.surface?.issues.map((issue,i)=><g key={'surface-'+i} fill="#f00083" fillOpacity=".5"><title>{issue.kind}</title>{issue.geometry?<path d={geometryPath(issue.geometry)} stroke="#f00083" strokeWidth=".5"/>:<circle cx={issue.at[0]} cy={issue.at[1]} r="1.5"/>}</g>)}
      {checkpoint.streets.roadRefinement.compoundJunctions?.map(j=><path key={j.at.join()} d={geometryPath(j.envelope)} fill="none" stroke="#087f78" strokeWidth="1.2" strokeDasharray="2 1"><title>Compound junction</title></path>)}
      {checkpoint.streets.roadRefinement.after.issues.overlappingEnvelopes.map((issue,i)=><path key={'overlap-'+i} d={geometryPath({type:'LineString',coordinates:[issue.from,issue.to]})} className="mg-refinement-overlap"/>)}
      {checkpoint.streets.roadRefinement.after.issues.closeJunctions.map((issue,i)=><path key={'close-'+i} d={geometryPath({type:'LineString',coordinates:[issue.from,issue.to]})} className="mg-refinement-close"/>)}
      {checkpoint.streets.roadRefinement.after.issues.residualSegments.map((issue,i)=><path key={'stub-'+i} d={geometryPath(issue.geometry)} className="mg-refinement-before"/>)}
      {[...checkpoint.streets.roadRefinement.after.issues.duplicateApproaches,...checkpoint.streets.roadRefinement.after.issues.bearingInconsistencies].map((issue,i)=><circle key={'bearing-'+i} cx={issue.at[0]} cy={issue.at[1]} r="2.8" className="mg-refinement-bearing"/>)}
      {checkpoint.streets.roadRefinement.after.issues.acuteApproaches.map((issue,i)=><circle key={'acute-'+i} cx={issue.at[0]} cy={issue.at[1]} r="2.5" className="mg-refinement-acute"/>)}
      {checkpoint.streets.roadRefinement.repairs.map((repair,i)=><g key={i}><path d={geometryPath(repair.before)} className="mg-refinement-before"/>{repair.after&&<path d={geometryPath(repair.after)} className="mg-refinement-repair"/>}<circle cx={repair.at[0]} cy={repair.at[1]} r="2" className="mg-refinement-marker"><title>{repair.reason}</title></circle></g>)}
    </g>}
    {overlays.civicDiagnostics && checkpoint?.streets?.civicDiagnostics && <g pointerEvents="none">
      {checkpoint.streets.civicDiagnostics.approaches.map((approach, i) =>
        <path key={i} className="mg-civic-approach" d={line(approach.geometry)} />)}
      {checkpoint.streets.civicDiagnostics.surfaceOverlaps.map((overlap, i) =>
        <Footprint key={i} className="mg-civic-overlap" d={geometryPath(overlap.geometry)} />)}
      {checkpoint.streets.civicDiagnostics.uncoveredCenterlines.map((gap, i) =>
        <path key={i} className="mg-civic-gap" d={geometryPath(gap.geometry)} />)}
      {['dangling', 'fragments', 'tightApproaches', 'disconnectedRoads', 'invalidJunctions'].flatMap(kind =>
        checkpoint.streets.civicDiagnostics[kind].map((issue, i) => {
          const at = issue.at ?? issue;
          return <circle key={kind + i} className={'mg-civic-issue mg-civic-' + kind} cx={at.x} cy={at.y} r="2.2" />;
        }))}
    </g>}
    {overlays.blocks && <Footprint className="mg-blocks" d={semantics?.finalBlocks ? geometryPath(semantics.finalBlocks) :
      checkpoint?.streets ? geometryPath(checkpoint.streets.finalBlocks) : paths.blocks} />}
    {semantics && showingDiagnostics && (!checkpoint || semantics.connectivity) && <PedestrianOverlays semantics={semantics} overlays={overlays} />}
    {checkpoint && !semantics?.connectivity && (semantics?.buildings || previewBuildings) &&
      <BuildingOverlays buildings={semantics?.buildings ?? previewBuildings} overlays={overlays} />}
    {semantics?.plazaDesigns && (overlays.plazaArchetypes || overlays.plazaZones || overlays.plazaCirculation || overlays.plazaAxes || overlays.plazaModules || overlays.plazaComposition || overlays.civicSectors || overlays.architecturalRooms) &&
      <PlazaDesignOverlay semantics={semantics} overlays={overlays} />}
    {overlays.busRoute && semantics?.busRoutes?.map(route => <path key={route.id} className="mg-bus-route" d={geometryPath(route.geometry)}><title>Bus route ({Math.round(route.length)} m, {route.stops.length} stops)</title></path>)}
    {overlays.parkAccess && semantics?.miniParkPlans?.flatMap(park=>park.destinations.map(d=><circle key={d.id} cx={d.at[0]} cy={d.at[1]} r=".5" fill={d.robotAccessible===false?'#c24b51':'#6b348e'}><title>{d.kind} access</title></circle>))}
    {semantics && <StreetFurniture items={checkpoint?.furnitureProgress ?? semantics.streetFurniture} highlight={furnitureHighlight} showCanopies={overlays.treeCanopies!==false} />}
    {overlays.traffic && semantics?.intersectionTraffic &&
      <IntersectionTrafficOverlay plan={semantics.signalPlan} junctions={semantics.intersectionTraffic} selection={trafficSelection} />}
    {expandedStreets && overlays.scaleReferences && semantics?.expandedStreetConfiguration && semantics.connectivity && <ScaleReferences semantics={semantics} />}
    {overlays.tensor && <>
      <path className="mg-field-major" d={paths.field.major} strokeWidth="0.9" />
      <path className="mg-field-minor" d={paths.field.minor} strokeWidth="0.85" />
      {city.tensor.bases.map(({ type, center }, i) => type === 'grid'
        ? <rect key={i} className="mg-grid-center" x={center.x - 3} y={center.y - 3} width="6" height="6"><title>Grid basis</title></rect>
        : <circle key={i} className="mg-radial-center" cx={center.x} cy={center.y} r="4"><title>Radial basis</title></circle>)}
    </>}
  </MapViewport>;
}

export default function MapGeneratorExperiment({ seed, metricStreets, expandedStreets, topCollapsed, bottomCollapsed, onToggleTop, onToggleBottom }) {
  const [groups, setGroups] = useState([]);
  const [draft, setDraft] = useState(null);
  const [applied, setApplied] = useState(null);
  const [roomierBlocks, setRoomierBlocks] = useState(true);
  const [streetDraft, setStreetDraft] = useState(expandedDefaults);
  const [streetSettings, setStreetSettings] = useState(expandedDefaults);
  const [cityResult, setCity] = useState(null);
  const useRoomierBlocks = metricStreets && roomierBlocks;
  const generation = useMemo(() => applied && ({
    seed: applied.seed, settings: streetGenerationSettings(applied.settings, useRoomierBlocks),
  }), [applied, useRoomierBlocks]);
  const city = cityResult?.generation === generation ? cityResult.city : null;
  const [analysisResult, setSemantics] = useState(null);
  const activeStreetSettings = expandedStreets ? streetSettings : null;
  const semantics = analysisResult?.city === city && analysisResult?.metricStreets === metricStreets &&
    analysisResult?.streetSettings === activeStreetSettings ? analysisResult?.value : null;
  const [robot, setRobot] = useState(robotDefaults);
  const [semanticBusy, setSemanticBusy] = useState(true);
  const [semanticError, setSemanticError] = useState('');
  const [overlays, setOverlays] = useState({treeCanopies:true});
  const [furnitureHighlight, setFurnitureHighlight] = useState(null);
  const [buildingId, setBuildingId] = useState(null);
  const [trafficSelection, setTrafficSelection] = useState(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const worker = useRef(null);
  const request = useRef({ id: 0 });
  const defaults = useRef(null);
  const semanticWorker = useRef(null);
  const appliedRobot = useRef(robotDefaults);
  const root = new URL(import.meta.env.BASE_URL + 'vendor/mapgenerator/', window.location.href).href;

  function generate(settings) {
    const appliedSeed = seed.trim() ? seed : String(crypto.getRandomValues(new Uint32Array(1))[0]);
    appliedRobot.current = validRobot(robot) ? robot : appliedRobot.current;
    if (expandedStreets) setStreetSettings(streetDraft);
    setApplied({ seed: appliedSeed, settings });
  }

  useEffect(() => {
    const instance = new Worker(new URL('../workers/mapgenerator.worker.js', import.meta.url), { type: 'module' });
    worker.current = instance;
    instance.onmessage = ({ data }) => {
      if (data.type === 'ready') {
        setGroups(data.groups);
        defaults.current = data.defaults;
        setDraft(data.defaults);
        generate(data.defaults);
      } else if (data.requestId !== request.current.id && data.requestId !== undefined) {
        return;
      } else if (data.type === 'city') {
        setCity({ city: data.city, generation: request.current.generation });
        setSemantics(null);
        setBusy(false);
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

  useEffect(() => {
    if (!generation) return;
    const id = request.current.id + 1;
    request.current = { id, generation };
    setBuildingId(null);
    setTrafficSelection(null);
    setFurnitureHighlight(null);
    setBusy(true);
    setError('');
    setSemanticBusy(true);
    setSemanticError('');
    worker.current.postMessage({ type: 'generate', requestId: id, ...generation });
  }, [generation]);

  useEffect(() => {
    if (!city) return;
    setBuildingId(null);
    setTrafficSelection(null);
    setSemanticBusy(true);
    setSemanticError('');
    const analysis = new Worker(new URL('../workers/semantics.worker.js', import.meta.url), { type: 'module' });
    semanticWorker.current = analysis;
    analysis.onmessage = ({ data }) => {
      if (semanticWorker.current !== analysis) return;
      if (data.semantics) setSemantics({ city, metricStreets, streetSettings: activeStreetSettings, value: data.semantics });
      setSemanticError(data.error ?? '');
      setSemanticBusy(false);
    };
    analysis.onerror = event => {
      if (semanticWorker.current !== analysis) return;
      setSemanticError(event.message || 'Semantic geometry worker failed');
      setSemanticBusy(false);
    };
    analysis.postMessage({ city, metricStreets, expandedSettings: activeStreetSettings, robot: appliedRobot.current });
    return () => {
      analysis.terminate();
      if (semanticWorker.current === analysis) semanticWorker.current = null;
    };
  }, [city, metricStreets, activeStreetSettings]);

  function download() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(semantics ? { ...city, semantics } : city, null, 2)], { type: 'application/json' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = expandedStreets ? 'mapgenerator-expanded-geometry.json' : metricStreets ? 'mapgenerator-metric-geometry.json' : 'mapgenerator-geometry.json';
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function applyClearance() {
    setSemanticBusy(true);
    setSemanticError('');
    appliedRobot.current = robot;
    semanticWorker.current.postMessage({ robot });
  }

  const inspectBuildings = semantics && (overlays.buildingUse || overlays.buildingAccess);
  const selectedBuilding = inspectBuildings && semantics.buildings.find(building => building.id === buildingId);
  const traffic = overlays.traffic && semantics?.intersectionTraffic;

  function selectOnMap(at) {
    if (traffic) {
      const anomaly=selectSignalAnomaly(semantics.signalPlan,[at.x,at.y]);
      if (anomaly) { setTrafficSelection(anomaly); setBuildingId(null); return; }
      const distanceTo = ([x, y]) => Math.hypot(x - at.x, y - at.y);
      let poleSelection, junctionSelection;
      let poleDistance = 1.6, junctionDistance = 16;
      for (const junction of traffic) {
        const distance = distanceTo(junction.at);
        if (distance < junctionDistance) {
          junctionSelection = { junctionId: junction.id };
          junctionDistance = distance;
        }
        if (distance > 28) continue;
        for (const signal of junction.signals) {
          const distance = distanceTo(signal.pole);
          if (distance < poleDistance) {
            poleSelection = { junctionId: junction.id, poleId: signal.poleId };
            poleDistance = distance;
          }
        }
      }
      const selection = poleSelection ?? junctionSelection;
      setTrafficSelection(selection ?? null);
      if (selection) {
        setBuildingId(null);
        return;
      }
    }
    if (!inspectBuildings) return;
    const inRing = ring => contains(ring.map(([x, y]) => ({ x, y })), at);
    const found = semantics.buildings.find(({ geometry }) => {
      const [shell, ...holes] = geometry.coordinates;
      return inRing(shell) && !holes.some(inRing);
    });
    setBuildingId(found?.id ?? null);
  }

  const showingDiagnostics = overlays.ramps || semanticOverlays.some(([key]) => overlays[key]);
  const fields = groups.flatMap(group => group.fields);
  const update = (key, value) => setDraft(current => ({ ...current, [key]: value }));
  const overlayControl = ([key, label]) => <label key={key} className="activity-control">
    <input type="checkbox" checked={Boolean(overlays[key])}
      onChange={e => setOverlays(current => ({ ...current, [key]: e.target.checked }))} />{label}
  </label>;
  const valid = draft && groups.every(group => group.fields.every(({ key, initial, min, max }) =>
    typeof initial === 'boolean' || (Number.isFinite(draft[key]) && draft[key] >= min && draft[key] <= max)));
  return (
    <section className={'agent-experiment mg-experiment' + (metricStreets ? ' mg-metric-profile' : '')}>
      <div className="agent-panel">
        {draft && <form className="mg-layout-controls" onSubmit={e => {
          e.preventDefault();
          if (valid && !busy) generate(draft);
        }}>
          <div className="agent-fields mg-primary">
            {primary.map(([key, label]) => {
              const field = fields.find(field => field.key === key);
              return field && <SettingField key={key} field={field} settings={draft} onChange={update} label={label} />;
            })}
          </div>
          <div className="agent-toolbar">
            <button type="submit" disabled={busy || !valid}>Regenerate</button>
            {metricStreets && <label className="activity-control">
              <input type="checkbox" checked={roomierBlocks} onChange={event => setRoomierBlocks(event.target.checked)} />
              Roomier blocks
            </label>}
            <button type="button" className="mg-essential-export" disabled={!city || busy || semanticBusy} onClick={download}>
              Download geometry JSON
            </button>
          </div>
          {expandedStreets && <fieldset className="agent-fields mg-settings">
            <legend>Street configuration</legend>
            {[['localParking', 'Local parking per side (%)'], ['avenueParking', 'Avenue parking per side (%)'],
              ['turningFrequency', 'Turning lane frequency (%)']].map(([key, label]) =>
              <label key={key}>{label}<input type="number" min="0" max="100" step="1"
                value={Math.round(streetDraft[key] * 100)}
                onChange={event => setStreetDraft(current => ({ ...current, [key]: Math.max(0, Math.min(1, Number(event.target.value) / 100)) }))} /></label>)}
          </fieldset>}
          <details className="agent-settings">
            <summary>Advanced layout settings</summary>
            {groups.map(({ label, fields }) => <fieldset className="agent-fields mg-settings" key={label}>
              <legend>{label}</legend>
              {fields.filter(field => !primaryKeys.has(field.key)).map(field =>
                <SettingField key={field.key} field={field} settings={draft} onChange={update} />)}
            </fieldset>)}
            <button type="button" onClick={() => setDraft(defaults.current)}>Reset layout settings</button>
          </details>
        </form>}
        <fieldset className="agent-fields mg-overlays">
          <legend>Map overlays</legend>
          {semanticOverlays.map(overlayControl)}
          {overlayControl(["treeCanopies","Tree canopies"])}
          {metricStreets && overlayControl(['traffic', 'Traffic layout'])}
          {expandedStreets && overlayControl(['scaleReferences', 'Scale references'])}
        </fieldset>
        <div className="mg-secondary">
          <details className="agent-settings">
            <summary>Robot dimensions and buffer</summary>
            <fieldset className="agent-fields mg-settings">
              <legend>Footprint and margin</legend>
              {robotFields.map(({ key, label, min, max }) =>
                <label key={key}>{label}<input type="number" min={min} max={max} step="0.001" value={robot[key]}
                  onChange={e => setRobot({ ...robot, [key]: e.target.value === '' ? '' : Number(e.target.value) })} /></label>)}
              <button type="button" disabled={!semantics || semanticBusy || !validRobot(robot)}
                onClick={applyClearance}>Evaluate clearance</button>
            </fieldset>
          </details>
          <details className="agent-settings">
            <summary>More map overlays</summary>
            <div className="agent-fields">{extraOverlays.map(overlayControl)}</div>
          </details>
        </div>
        <button className="mg-panel-tab" type="button" aria-expanded={!topCollapsed} onClick={onToggleTop}>{topCollapsed ? "Expand top panel" : "Collapse top panel"}</button>
      </div>
      <div className="agent-map-shell">
        {error && <p role="alert">{error}</p>}
        {city && <MapGeneratorMap city={city} overlays={overlays} semantics={semantics} showingDiagnostics={showingDiagnostics}
          onSelect={inspectBuildings || traffic ? selectOnMap : undefined} furnitureHighlight={furnitureHighlight}
          metricStreets={metricStreets} expandedStreets={expandedStreets} trafficSelection={trafficSelection} />}
      </div>
      <footer className="agent-status">
        <div className="agent-metrics mg-compact-feature">
          {city && <span>Seed {city.seed}</span>}
          {selectedBuilding && <span>Building {selectedBuilding.id}</span>}
          {traffic && trafficSelection && <span>Junction {trafficSelection.junctionId}{trafficSelection.poleId != null ? ' · Pole '+trafficSelection.poleId : ''}</span>}
        </div>
        {busy && <div role="status">Generating MapGenerator geometry…</div>}
        {!busy && semanticBusy && <div role="status">Computing pedestrian surfaces…</div>}
        {semanticError && <div role="alert">Pedestrian geometry failed. {semanticError}</div>}
        {selectedBuilding && <section className="agent-settings" aria-label="Selected building">
          <strong>Building {selectedBuilding.id} · {selectedBuilding.use} · {Math.round(selectedBuilding.area).toLocaleString()} m²</strong>
          {selectedBuilding.use === 'mixed-use' && <div>Shop at ground level · residential above</div>}
          {selectedBuilding.entrances.length ? <ul>
            {selectedBuilding.entrances.map(entrance => <li key={entrance.id}>
              {entrance.serves.join(' + ')} · {entrance.access} access · {entrance.robotAccessible ? 'robot delivery point' : 'insufficient robot clearance'}
            </li>)}
          </ul> : <div>No public entrance found</div>}
        </section>}
        {semantics && <StreetFurnitureLegend items={semantics.streetFurniture} plazaStats={semantics.plazaFurnitureStats}
          highlight={furnitureHighlight} onHighlight={setFurnitureHighlight} />}
        {traffic && <TrafficInspector plan={semantics.signalPlan} junctions={traffic} selection={trafficSelection} onSelect={setTrafficSelection} />}
        {showingDiagnostics && semantics && <PedestrianDiagnostics semantics={semantics} overlays={overlays} />}
        <div className="agent-metrics mg-footer-links">
          {city && <>
            <span>{city.width} × {city.height} m</span><span>Seed {city.seed}</span>
            {metricStreets && <span>{city.settings.minorSpacing} m local street spacing</span>}
            <span>{city.blocks.length} blocks · {semantics?.buildings.length ?? city.buildings.length} footprints</span>
            {city.development && <span>{city.development.singleBuilding} single-building lots · {city.development.vacant} intentional vacancies</span>}
            {(overlays.roads || metricStreets) && (metricStreets ? ['main', 'major', 'minor', 'oneway'] : ['main', 'major', 'minor']).map(kind =>
              <span className="mg-road-legend" key={kind}><i className={'mg-key mg-key-' + kind} />
                {expandedStreets ? (kind === 'oneway' ? 'One-way · 1–2 lanes' : kind[0].toUpperCase() + kind.slice(1)) :
                kind === 'oneway' ? 'One-way · 1 lane · ' + metricRoadWidths[kind] + ' m' :
                  kind[0].toUpperCase() + kind.slice(1) + (metricStreets ? ` · ${lanesPerDirection[kind]}+${lanesPerDirection[kind]} lanes · ${metricRoadWidths[kind]} m` : '')}</span>)}
            {city.settings.water && (!city.water.sea.length || !city.water.river.length) && <span>Upstream water trace incomplete</span>}
          </>}
          {expandedStreets && semantics?.metricRoads.stalls && <>
            <span>{semantics.metricRoads.stalls.length} parking spaces</span>
            <span>{semantics.metricRoads.configurations.flatMap(config => config.pockets).length} turn-lane approaches</span>
            {overlays.scaleReferences && <span>Scale references · car 4.6 × 1.8 m · pedestrian 0.55 m · robot {semantics.robot.length} × {semantics.robot.width} m</span>}
          </>}
          <span><a href="https://github.com/ProbableTrain/MapGenerator">MapGenerator by ProbableTrain and contributors</a></span>
          <span><a href={new URL('COPYING.LESSER', root).href}>LGPL-3.0-only</a></span>
          <span><a href={new URL('NOTICE.md', root).href}>Notices and rebuild</a></span>
          <span><a href={new URL('source.tar.gz', root).href} download>Engine source</a></span>
        </div>
        <button className="mg-panel-tab" type="button" aria-expanded={!bottomCollapsed} onClick={onToggleBottom}>{bottomCollapsed ? "Expand bottom panel" : "Collapse bottom panel"}</button>
      </footer>
    </section>
  );
}
