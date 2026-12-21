import assert from 'node:assert/strict';
import test from 'node:test';
import { inflateSync } from 'node:zlib';
import { polygon, subtract, write } from '../src/city/semantics/geometry.js';
import { createPlazaDataset, PLAZA_SCHEMA } from '../src/city/plaza-dataset.js';
import { createPlazaPdf } from '../src/city/plaza-contact-sheets.js';
import { makePlazaZip } from '../src/plaza-export-files.js';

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
