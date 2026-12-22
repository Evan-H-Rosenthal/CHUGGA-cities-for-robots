import assert from 'node:assert/strict';
import test from 'node:test';
import { inflateSync } from 'node:zlib';
import { polygon, subtract, write } from '../src/city/semantics/geometry.js';
import { createPlazaDataset, PLAZA_SCHEMA, ARCHITECTURAL_PLAZA_SCHEMA } from '../src/city/plaza-dataset.js';
import { createPlazaPdf } from '../src/city/plaza-contact-sheets.js';
import { makePlazaZip } from '../src/plaza-export-files.js';
import { createMapCheckpoints, defaults } from '../public/vendor/mapgenerator/engine.mjs';
import { streetGenerationSettings, expandedDefaults } from '../src/city/mapgenerator-profiles.js';
import { createPedestrianStages, buildPedestrianSemantics } from '../src/city/semantics/index.js';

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
  const traces = JSON.parse(JSON.stringify(model.plazaTrace));
  assert.equal(serialized.metadata.schemaVersion, ARCHITECTURAL_PLAZA_SCHEMA);
  assert.equal(serialized.metadata.experimentVersion, 'rooms-rails-bays-v1');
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
  for (const [index, plaza] of serialized.plazas.entries()) {
    const page = contents[index];
    assert(page.includes(plaza.id));
    if (plaza.design?.architectural) {
      const plan = plaza.design.architectural;
      assert(page.includes('Architecture: dashed purple rooms'));
      assert(page.includes('0.443 0.275 0.643 RG')); // room boundary
      if (plan.sharedPaths.length) assert(page.includes('0.082 0.341 0.675 RG'));
      if (plan.rails.length) assert(page.includes('0.812 0.431 0.125 RG'));
      if (plan.rails.some(rail => rail.bays.some(bay => bay.installed))) assert(page.includes('0.094 0.529 0.294 RG'));
      if (plan.rails.some(rail => rail.bays.some(bay => !bay.installed))) assert(page.includes('0.71 0.278 0.224 RG'));
    }
  }
  console.log('Architectural export verified:', serialized.plazaCount, 'pages,', ordinary.length, 'ordinary plazas,',
    bayCount, 'installed bays,', omittedCount, 'omitted bays,', routeCount, 'shared paths.');
});
