import assert from 'node:assert/strict';
import test from 'node:test';
import { inflateSync } from 'node:zlib';
import { polygon, subtract, write } from '../../src/engine/geometry/geometry.js';
import { createPlazaDataset, PLAZA_SCHEMA, ARCHITECTURAL_PLAZA_SCHEMA } from '../../src/exporters/plazas/plaza-dataset.js';
import { createPlazaPdf } from '../../src/exporters/plazas/plaza-contact-sheets.js';
import { architecturalOverlayPrimitives, architecturalOverlayStyles, ARCHITECTURAL_OVERLAY_VERSION } from '../../src/viewer/plaza-architectural-overlay.js';
import { architecturalTraceRecords } from '../../src/exporters/plazas/plaza-export-validation.js';
import { makePlazaZip } from '../../src/exporters/plazas/plaza-export-files.js';
import { createMapCheckpoints, defaults } from '../../public/vendor/mapgenerator/engine.mjs';
import { streetGenerationSettings, expandedDefaults } from '../../src/engine/roads/mapgenerator-profiles.js';
import { createPedestrianStages, buildPedestrianSemantics } from '../../src/engine/pipeline/stages/index.js';

test('plaza export preserves holes, original context coordinates, occupancy and a vector page per plaza', async () => {
  const box = (l, t, r, b) => polygon([[l,t],[r,t],[r,b],[l,b]]);
  const shape = subtract(box(20,20,36,36), box(26,26,30,30));
  const fixture = box(21,21,22,23);
  const building = box(36,20,44,36);
  const plaza = { id: 7, use: 'plaza', geometry: write(shape), streetSidewalk: write(box(20,17,36,20)), robotAccessible: true };
  const surfaces = { plaza: write(shape), building: write(building), pedestrian: plaza.streetSidewalk };
  const before = { surfaces, curbs: [] };
  const after = {
    surfaces: { ...surfaces, plaza: write(subtract(shape, fixture)) },
    buildings: [{ id: 10, use: 'residential', geometry: write(building), entrances: [] }],
    plazaCandidates: [plaza], plazaDesigns: [{ plazaId: 7, archetype: 'residential-courtyard', zones: {}, modules: [] }],
    plazaFurnitureStats: [{ plazaId: 7, itemCount: 1 }], crossings: [], parkEntrances: [], pedestrianBridges: [],
    robot: { requiredClearanceMeters: 1.2 }, connectivity: { robotComponents: [{ id: 1, geometry: write(shape.buffer(-0.6)) }] },
  };
  const model = { buildingPlans: [], crossingLinks: [], entrances: [], parking: [], bridges: [], exportFurniture: [
    { id: 5, plazaId: 7, context: 'plaza', kind: 'bench', center: [21.5,22], length: 2, width: 1, bearingRadians: Math.PI/2,
      geometry: write(fixture), occupiedGeometry: write(fixture.buffer(0.1)), reservationGeometry: write(fixture.buffer(0.3)) },
  ] };
  const dataset = createPlazaDataset({ city: { seed: 'fixture', width: 60, height: 60 }, before, after, model,
    stageInputs: [{ stage: 6 }], revision: 'test' });
  assert.equal(dataset.metadata.schemaVersion, PLAZA_SCHEMA);
  const [record] = dataset.plazas;
  assert.equal(dataset.plazaCount, 1);
  assert.equal(record.id, 'plaza-7');
  assert.deepEqual(record.boundary, plaza.geometry);
  assert.equal(record.boundary.coordinates.length, 2);
  assert.equal(record.area, 240);
  assert.equal(record.perimeter, 80);
  assert.equal(record.adjacentBuildings[0].walls.length, 4);
  assert.equal(record.furniture[0].belongsToPlaza, true);
  assert.deepEqual(record.furniture[0].physicalFootprint, model.exportFurniture[0].geometry);
  assert.deepEqual(record.furniture[0].reservationGeometry, model.exportFurniture[0].reservationGeometry);
  assert.notDeepEqual(record.furniture[0].robotClearanceFootprint, record.furniture[0].occupiedUseFootprint);
  assert.notDeepEqual(record.beforeSurfaces.plaza, record.afterSurfaces.plaza);
  const pdf = await createPlazaPdf(dataset);
  const bytes = Buffer.from(await pdf.arrayBuffer());
  assert(bytes.toString('latin1').includes('/Count 1'));
  const stream = bytes.indexOf('stream\n') + 7, end = bytes.indexOf('\nendstream', stream);
  const page = inflateSync(bytes.subarray(stream, end)).toString();
  assert(page.includes('01  Empty plaza / pre-furniture') && page.includes('02  Furnished plaza') && page.includes('03  Diagnostics / final clearance'));
  assert(page.includes('plaza-7'));
  const zip = await makePlazaZip([{ name: 'plaza-contact-sheets.pdf', blob: pdf }, { name: 'plazas.json', blob: new Blob([JSON.stringify(dataset)]) }]);
  const archive = Buffer.from(await zip.arrayBuffer());
  assert.equal(archive.readUInt32LE(0), 0x04034b50);
  assert.equal(archive.readUInt32LE(archive.length - 22), 0x06054b50);
  assert.equal(archive.readUInt16LE(archive.length - 12), 2);
});


test('architectural plaza export preserves actual rooms, shared paths, rails, bays and placement trace', async () => {
  const seed = '100';
  const settings = {
    ...streetGenerationSettings({ ...defaults, width: 350, height: 350, radials: 1 }, true),
    designRadialCenters: true, repairCircularRings: true, rebuildRadialGraph: true, upstreamCivicCenters: true,
  };
  const session = await createMapCheckpoints(seed, settings);
  const streets = createPedestrianStages(await session.streets(settings), {
    metricStreets: true, expandedSettings: expandedDefaults, designedPlazas: true,
    composedPlazas: true, refinedUrban: true, architecturalPlazas: true, tracePlazas: true,
  });
  const city = await session.buildings(settings);
  const ground = streets.buildings(city).ground();
  const before = ground.preview(), model = ground.furniture(), after = buildPedestrianSemantics(model);
  const dataset = createPlazaDataset({
    city, before, after, model, stageInputs: [{ stage: 6, architecturalPlazas: true }], revision: 'test',
  });
  const serialized = JSON.parse(JSON.stringify(dataset));
  const traces = JSON.parse(JSON.stringify(architecturalTraceRecords(model)));
  assert.equal(serialized.metadata.schemaVersion, ARCHITECTURAL_PLAZA_SCHEMA);
  assert.equal(serialized.metadata.experimentVersion, 'rooms-rails-bays-v1');
  assert.equal(serialized.metadata.visualDiagnostics.version, ARCHITECTURAL_OVERLAY_VERSION);
  assert.deepEqual(serialized.metadata.visualDiagnostics.styles, architecturalOverlayStyles);
  assert(serialized.metadata.visualDiagnostics.validation.installedBays > 0);
  assert.equal(serialized.metadata.seed, seed);
  const ordinary = serialized.plazas.filter(plaza => plaza.design?.architectural);
  const civic = serialized.plazas.filter(plaza => plaza.design?.civic);
  assert(ordinary.length > 0 && civic.length > 0);
  assert.equal(serialized.plazaCount, after.plazaCandidates.filter(plaza => plaza.use === 'plaza').length);
  let bayCount = 0, omittedCount = 0, routeCount = 0;
  for (const plaza of ordinary) {
    const plan = plaza.design.architectural;
    const source = after.plazaDesigns.find(design => design.plazaId === plaza.plazaId);
    assert.deepEqual(plan, JSON.parse(JSON.stringify(source.architectural)));
    assert.deepEqual(plan.sharedPaths, plaza.design.circulationRoutes);
    assert(plan.rooms.length > 0 && plan.morphology);
    assert.equal(plan.roomDecisions.length, plan.rooms.length);
    routeCount += plan.sharedPaths.length;
    const trace = traces.find(record => record.id === plaza.id);
    assert(trace);
    assert.deepEqual(trace.architectural, plan);
    assert.deepEqual(trace.selectedComposition, plaza.design.composition);
    assert.deepEqual(trace.visualDiagnostics.primitives, JSON.parse(JSON.stringify(architecturalOverlayPrimitives(source))));
    assert.equal(plaza.visualDiagnostics.version, ARCHITECTURAL_OVERLAY_VERSION);
    const ownPrimitives = plaza.visualDiagnostics.primitives.filter(primitive => primitive.plazaId === plaza.plazaId);
    assert.deepEqual(ownPrimitives, trace.visualDiagnostics.primitives);
    const alternatives = trace.events.filter(event => event.type === 'architectural-alternative');
    assert.equal(alternatives.length, 3);
    const selected = alternatives.find(event => event.index === plaza.design.composition.selected);
    assert(selected);
    assert.deepEqual(selected.score, plaza.design.composition.score);
    assert.deepEqual(selected.rails, plan.rails);
    for (const rail of plan.rails) {
      assert(plan.rooms.some(room => room.id === rail.roomId));
      assert(rail.geometry && Number.isFinite(rail.pitch));
      assert(Array.isArray(rail.intervals));
      for (const bay of rail.bays) {
        if (!bay.installed) {
          assert(bay.reason);
          omittedCount++;
          continue;
        }
        bayCount++;
        assert(plaza.design.modules.some(module => module.id === bay.moduleId && module.bayId === bay.id));
        for (const itemId of bay.itemIds) {
          const fixture = plaza.furniture.find(item => item.id === itemId);
          assert(fixture?.belongsToPlaza);
          assert.equal(fixture.bayId, bay.id);
          assert.equal(fixture.railId, rail.id);
        }
        assert(trace.events.some(event => event.type === 'final-module' &&
          event.moduleId === bay.moduleId && event.candidateId === bay.candidateId));
      }
    }
  }
  assert(bayCount > 0 && omittedCount > 0 && routeCount > 0);
  assert(civic.every(plaza => !plaza.design.architectural));
  const pdf = await createPlazaPdf(serialized);
  const bytes = Buffer.from(await pdf.arrayBuffer());
  assert(bytes.toString('latin1').includes('/Count ' + serialized.plazaCount + ' '));
  // Inspect actual decompressed vector page streams, not only their legends.
  const contents = [];
  const streamHeader = /<< \/Length (\d+) \/Filter \/FlateDecode >>\nstream\n/g;
  const latin = bytes.toString('latin1');
  for (const match of latin.matchAll(streamHeader)) {
    const start = match.index + match[0].length;
    contents.push(inflateSync(bytes.subarray(start, start + Number(match[1]))).toString());
  }
  assert.equal(contents.length, serialized.plazaCount);
  const allPrimitives = after.plazaDesigns.flatMap(architecturalOverlayPrimitives);
  for (const [index, plaza] of serialized.plazas.entries()) {
    const page = contents[index];
    assert(page.includes(plaza.id) && page.includes('04  Rooms, shared paths, rails and bays'));
    const panel = page.slice(page.indexOf('04  Rooms, shared paths, rails and bays'), page.indexOf('Fixture key'));
    const { crop } = plaza;
    const scale = Math.min(462 / Math.max(0.1, crop.width), 480 / Math.max(0.1, crop.height));
    const ox = 1498 + (472 - crop.width * scale) / 2, oy = 105 + (490 + crop.height * scale) / 2;
    const fmt = n => Number(n.toFixed(3)).toString();
    const map = at => fmt(ox + (at[0] - crop.minX) * scale) + ' ' + fmt(oy - (at[1] - crop.minY) * scale);
    const pathCommands = coordinates => coordinates.map((at, i) => map(at) + (i ? ' l' : ' m')).join('\n');
    const rgb = hex => hex.slice(1).match(/../g).map(n => fmt(parseInt(n,16)/255)).join(' ');
    for (const primitive of plaza.visualDiagnostics.primitives) {
      assert.deepEqual(primitive, JSON.parse(JSON.stringify(allPrimitives.find(item => item.id === primitive.id))));
      const style = architecturalOverlayStyles[primitive.style];
      assert(panel.includes(rgb(style.stroke) + ' RG'));
      if (style.dash) assert(panel.includes('[' + style.dash.map(n => fmt(n * scale)).join(' ') + '] 0 d'));
      if (style.fillOpacity !== undefined) assert(panel.includes('/Overlay-' + primitive.style + ' gs'));
      if (primitive.text) assert(panel.includes('(' + primitive.text + ') Tj ET'));
      else if (primitive.at) assert(panel.includes(map([primitive.at[0] + style.radius, primitive.at[1]]) + ' m'));
      else {
        const {type,coordinates} = primitive.geometry;
        const paths = type === 'Polygon' ? coordinates : type === 'MultiPolygon' ? coordinates.flat() :
          type === 'MultiLineString' ? coordinates : [coordinates];
        for (const path of paths) {
          if (path.length) assert(panel.includes(pathCommands(path)), 'PDF omitted or shifted ' + primitive.id);
        }
      }
    }
  }
  const corrupt = { ...after, plazaDesigns: after.plazaDesigns.map(design => design.architectural ?
    { ...design, architectural: undefined } : design) };
  assert.throws(() => createPlazaDataset({city,before,after:corrupt,model,stageInputs:[{stage:6,architecturalPlazas:true}],revision:'test'}),
    /ordinary plaza has no rooms\/rails\/bays plan/);
  assert.throws(() => createPlazaDataset({city,before,after,model:{...model,plazaTrace:[]},stageInputs:[{stage:6,architecturalPlazas:true}],revision:'test'}),
    /generation trace is missing/);
  const wrongTrace = structuredClone(model.plazaTrace);
  const firstOrdinary = wrongTrace.find(record => record.plazaId === ordinary[0].plazaId);
  firstOrdinary.events.find(event => event.type === 'architectural-alternative' &&
    event.index === ordinary[0].design.composition.selected).rails = [{ id: 'wrong-rail' }];
  assert.throws(() => createPlazaDataset({city,before,after,model:{...model,plazaTrace:wrongTrace},stageInputs:[{stage:6,architecturalPlazas:true}],revision:'test'}),
    /selected alternative differs from the rendered plan/);
  console.log('Architectural export verified:', serialized.plazaCount, 'pages,', ordinary.length, 'ordinary plazas,',
    bayCount, 'installed bays,', omittedCount, 'omitted bays,', routeCount, 'shared paths.');
});


test('architectural PDF crops include neighboring plaza annotations without changing canonical plan geometry', async () => {
  const box = (l, t, r, b) => polygon([[l,t],[r,t],[r,b],[l,b]]);
  const shapes = [box(10,10,20,20),box(24,10,34,20)];
  const score = {total:0};
  const designs = shapes.map((shape, i) => {
    const id = i + 1;
    const geometry = write(shape);
    const room = {id:1,parti:'court',area:100,geometry,labelAt:[15+14*i,15]};
    const plan = {morphology:'compact',rooms:[room],rails:[],namedVoids:[],sharedPaths:[],
      roomDecisions:[{roomId:1,reason:'intentional-clear-passage'}]};
    return {plazaId:id,archetype:'public-square',architectural:plan,morphology:'compact',zones:{},modules:[],circulationRoutes:[],
      composition:{selected:0,score}};
  });
  const plazaCandidates = shapes.map((shape,i)=>({id:i+1,use:'plaza',geometry:write(shape),streetSidewalk:write(box(10+14*i,8,20+14*i,10)),robotAccessible:true}));
  const surfaces={plaza:write(shapes[0].union(shapes[1]))};
  const trace = designs.map(design=>({id:'plaza-'+design.plazaId,plazaId:design.plazaId,candidates:[],
    events:[0,1,2].map(index=>({type:'architectural-alternative',index,score,rails:[],sharedPaths:[]}))}));
  const after={surfaces,plazaCandidates,plazaDesigns:designs,plazaFurnitureStats:[],buildings:[],crossings:[],
    robot:{requiredClearanceMeters:1.2},connectivity:{robotComponents:[]}};
  const model={buildingPlans:[],crossingLinks:[],entrances:[],parking:[],bridges:[],exportFurniture:[],plazaTrace:trace,geometry:{plazaDesigns:designs}};
  const dataset=createPlazaDataset({city:{seed:'neighbors',width:60,height:50},before:{surfaces,curbs:[]},after,model,
    stageInputs:[{stage:6,architecturalPlazas:true}],revision:'test'});
  for(const plaza of dataset.plazas){
    assert.deepEqual(new Set(plaza.visualDiagnostics.primitives.map(item=>item.plazaId)),new Set([1,2]));
    assert.deepEqual(plaza.design.architectural,designs[plaza.plazaId-1].architectural);
  }
});
