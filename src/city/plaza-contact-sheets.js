const W = 1500, H = 690;
const panelWidth = 472, panelHeight = 490;
const colors = {
  water: '#a8d6ef', waterfront: '#e6dfd0', shoreline: '#e6dfd0', road: '#91979a', median: '#b7d397',
  parkingLot: '#c4c1b7', fencedLot: '#d1c5b3', parkGrass: '#bedaaf', greenspace: '#9dc38c', parkFence: '#787262',
  pedestrian: '#eae6db', coastalSidewalk: '#eae6db', parkSidewalk: '#eae6db', parkPath: '#f5f0e5',
  plaza: '#f3d993', crossing: '#91979a', drivewayCrossing: '#e6d9bf', building: '#a29a90',
};
const zoning = { residential: '#75b477', office: '#67b8b2', commercial: '#70a6da', 'mixed-use': '#a982bb' };
const fixtureColors = {
  tree: '#416834', bench: '#875b3d', streetlight: '#364454', trafficLight: '#d19629', trashBin: '#323c34',
  bikeRack: '#5787bc', hydrant: '#d65044', tableSet: '#ad7844', sculpture: '#78718d', fountain: '#398ec2',
  bollard: '#252a30', kiosk: '#bf6335', planter: '#698944', sign: '#576a88', busShelter: '#167b88', busStopSign: '#2257c6',
};
const fixtureNames = { tree: 'Tree / well', bench: 'Bench', streetlight: 'Streetlight', trafficLight: 'Signal pole', trashBin: 'Bin',
  bikeRack: 'Bike rack', hydrant: 'Hydrant', tableSet: 'Table & chairs', sculpture: 'Sculpture', fountain: 'Fountain',
  bollard: 'Bollard', kiosk: 'Kiosk', planter: 'Planter', sign: 'Sign', busShelter: 'Bus shelter', busStopSign: 'Bus stop sign' };
const zoneColors = { facade: '#987fbd', streetTransition: '#3f91ae', activity: '#eaac49', focal: '#d96345', openSpace: '#73b76a', circulation: '#5d9eea' };
const fmt = value => Number(value.toFixed(3)).toString();
const rgb = value => value.slice(1).match(/../g).map(hex => fmt(parseInt(hex, 16) / 255)).join(' ');
const escape = value => String(value ?? '').replace(/[^\x20-\x7e]/g, '-').replace(/[\\()]/g, '\\$&');

function pageCommands(plaza, metadata, page, total) {
  const commands = [];
  const add = (...parts) => commands.push(parts.join(' '));
  const text = (at, label, size = 11, bold = false) =>
    add('0.12 0.16 0.18 rg BT', '/' + (bold ? 'F2' : 'F1'), size, 'Tf', fmt(at[0]), fmt(at[1]), 'Td', '(' + escape(label) + ') Tj ET');
  const rect = (x, y, w, h, fill, outline) => {
    if (fill) add(rgb(fill), 'rg');
    if (outline) add(rgb(outline), 'RG', '0.7 w');
    add(fmt(x), fmt(y), fmt(w), fmt(h), 're', fill && outline ? 'B' : fill ? 'f' : 'S');
  };
  text([22, H - 29], plaza.id + '  |  ' + (plaza.archetype ?? 'unclassified') + (plaza.design?.morphology ? ' / ' + plaza.design.morphology : ''), 23, true);
  text([22, H - 49], 'Seed ' + metadata.seed + '  |  ' + plaza.area.toFixed(1) + ' m2  |  ' + plaza.perimeter.toFixed(1) +
    ' m perimeter  |  ' + plaza.bounds.width.toFixed(1) + ' x ' + plaza.bounds.height.toFixed(1) + ' m bounds', 12);
  text([W - 140, H - 30], page + ' / ' + total, 12, true);
  const scale = Math.min((panelWidth - 10) / Math.max(0.1, plaza.crop.width), (panelHeight - 10) / Math.max(0.1, plaza.crop.height));
  const renderPanel = (panel, title, surfaces, diagnostic, furnished) => {
    const left = 22 + panel * (panelWidth + 20), bottom = 105;
    text([left, bottom + panelHeight + 13], title, 14, true);
    rect(left, bottom, panelWidth, panelHeight, '#f6f3ec', '#9a9a8f');
    const originX = left + (panelWidth - plaza.crop.width * scale) / 2;
    const originY = bottom + (panelHeight + plaza.crop.height * scale) / 2;
    const map = at => [originX + (at[0] - plaza.crop.minX) * scale, originY - (at[1] - plaza.crop.minY) * scale];
    const path = (coords, close = false) => {
      if (!coords?.length) return;
      const start = map(coords[0]); add(fmt(start[0]), fmt(start[1]), 'm');
      for (const at of coords.slice(1)) { const p = map(at); add(fmt(p[0]), fmt(p[1]), 'l'); }
      if (close) add('h');
    };
    function draw(geometry, fill, stroke, width = 0.1, alpha = false, dashed = false) {
      if (!geometry) return;
      if (geometry.type === 'GeometryCollection') { geometry.geometries.forEach(g => draw(g, fill, stroke, width, alpha, dashed)); return; }
      add('q');
      if (fill) add(rgb(fill), 'rg');
      if (stroke) add(rgb(stroke), 'RG', fmt(Math.max(0.35, width * scale)), 'w', '1 j 1 J');
      if (alpha) add('/GS1 gs');
      if (dashed) add('[3 2] 0 d');
      const { type, coordinates } = geometry;
      if (type === 'Polygon') coordinates.forEach(ring => path(ring, true));
      else if (type === 'MultiPolygon') coordinates.forEach(poly => poly.forEach(ring => path(ring, true)));
      else if (type === 'LineString') path(coordinates);
      else if (type === 'MultiLineString') coordinates.forEach(ring => path(ring));
      else { add('Q'); return; }
      add(fill && stroke ? 'B*' : fill ? 'f*' : 'S'); add('Q');
    }
    const line = coords => ({ type: 'LineString', coordinates: coords });
    const circle = (center, radius) => ({ type: 'Polygon', coordinates: [Array.from({ length: 37 }, (_, i) =>
      [center[0] + radius * Math.cos(i * Math.PI / 18), center[1] + radius * Math.sin(i * Math.PI / 18)])] });
    add('q', fmt(originX), fmt(originY - plaza.crop.height * scale),
      fmt(plaza.crop.width * scale), fmt(plaza.crop.height * scale), 're W n');
    for (const key of Object.keys(colors)) draw(surfaces[key], colors[key]);
    for (const bridge of plaza.pedestrianBridges) draw(bridge.geometry, '#eee5d3', '#827b69', 0.1);
    for (const building of plaza.adjacentBuildings) draw(building.geometry, zoning[building.use] ?? colors.building, '#534d48', 0.16);
    for (const stall of plaza.parkingStalls) draw(stall.geometry, null, '#eeeae4', 0.1);
    for (const [key, marks] of Object.entries(plaza.roadMarkings)) for (const geometry of marks)
      draw(geometry, null, key === 'center' ? '#f6d25d' : '#ffffff', 0.11);
    for (const curb of plaza.curbs) draw(curb, null, '#656766', 0.115);
    for (const crossing of plaza.crossings) {
      if (crossing.kind === 'scramble') { draw(crossing.geometry, '#d9dfe2', '#ffffff', 0.25, true); continue; }
      if (crossing.ends?.length !== 2 || !crossing.width) { draw(crossing.geometry, '#f4f3e9'); continue; }
      add('q');
      const geometry = crossing.geometry;
      if (geometry.type === 'Polygon') geometry.coordinates.forEach(ring => path(ring, true));
      else if (geometry.type === 'MultiPolygon') geometry.coordinates.forEach(poly => poly.forEach(ring => path(ring, true)));
      else { add('Q'); continue; }
      add('W* n 1 1 1 RG 0 J', fmt(crossing.width * scale), 'w', '[' + fmt(0.5 * scale) + ' ' + fmt(0.48 * scale) + '] 0 d');
      path(crossing.ends.map(end => end.curb)); add('S Q');
    }
    for (const tree of plaza.medianTrees ?? []) {
      draw(circle(tree.center, tree.displayCanopyDiameter / 2), '#459c55', null, 0.1, true);
      draw(circle(tree.center, tree.displayTrunkDiameter / 2), '#695538');
    }
    draw(plaza.boundary, null, '#956d23', 0.16, false, true);
    if (diagnostic) {
      for (const component of plaza.robotCenterComponents) draw(component.geometry, '#538bda', null, 0.1, true);
      for (const [key, geometry] of Object.entries(plaza.design?.zones ?? {}))
        draw(geometry, zoneColors[key] ?? '#929292', zoneColors[key] ?? '#929292', 0.08, true);
      for (const region of plaza.protectedRegions) draw(region.geometry, '#cf4338', null, 0.1, true);
      for (const route of plaza.design?.circulationRoutes ?? []) draw(line(route), null, '#1557ac', 0.15, false, true);
      for (const axis of [...(plaza.design?.axes?.main ?? []), ...(plaza.design?.axes?.entrance ?? [])]) draw(axis, null, '#a534a9', 0.13, false, true);
      for (const module of plaza.design?.modules ?? []) draw(module.geometry, null, '#a45a0b', 0.13, false, true);
      for (const room of plaza.design?.architectural?.rooms ?? []) draw(room.geometry, null, '#7146a4', 0.18, false, true);
      for (const rail of plaza.design?.architectural?.rails ?? []) {
        draw(rail.geometry, null, '#cf6e20', 0.22);
        for (const bay of rail.bays) {
          if (bay.installed) draw(bay.geometry, null, '#18874b', 0.16, false, true);
          else draw(circle(bay.center, 0.35), '#f2d1bf', '#b54739', 0.1);
        }
      }
      for (const item of plaza.furniture) {
        draw(item.robotClearanceFootprint, '#d9534f', null, 0.1, true);
        draw(item.reservationGeometry ?? item.bypassGeometry, null, '#b65724', 0.09, false, true);
      }
    }
    if (furnished) for (const item of plaza.furniture) {
      if (item.canopyDiameter) draw(circle(item.center, item.canopyDiameter / 2), '#459c55', null, 0.1, true);
      draw(item.physicalFootprint, fixtureColors[item.kind] ?? '#705c49', '#302d2a', 0.075);
      if (item.parts) for (const part of item.parts) draw(part.geometry, fixtureColors[item.kind] ?? '#705c49', '#302d2a', 0.08);
      if (Number.isFinite(item.bearingRadians)) {
        const angle = item.bearingRadians, length = Math.max(0.36, item.length * 0.38);
        const end = [item.center[0] + Math.cos(angle) * length, item.center[1] + Math.sin(angle) * length];
        draw(line([item.center, end]), null, '#f9f8f0', 0.09);
      }
      if (item.facing) draw(line([item.center, item.center.map((value, i) => value + item.facing[i] * Math.max(0.7, item.width / 2 + 0.45))]), null, '#30363a', 0.1);
    }
    for (const building of plaza.adjacentBuildings) for (const entrance of building.entrances) {
      draw(line(entrance.door), null, '#a02c53', 0.28);
      if (entrance.deliveryPoint && diagnostic) draw(circle(entrance.deliveryPoint, 0.22), '#1e6b5c');
    }
    add('Q');
    const units = [1, 2, 5, 10, 20, 50, 100].filter(value => value * scale <= panelWidth * 0.24).at(-1) ?? 1;
    rect(left + 8, bottom + 7, units * scale + 12, 24, '#ffffff');
    rect(left + 14, bottom + 12, units * scale, 4, '#26332f');
    text([left + 14, bottom + 21], units + ' m', 9, true);
  };
  renderPanel(0, '01  Empty plaza / pre-furniture', plaza.beforeSurfaces, false, false);
  renderPanel(1, '02  Furnished plaza', plaza.afterSurfaces, false, true);
  renderPanel(2, '03  Diagnostics / final clearance', plaza.afterSurfaces, true, true);
  const kinds = [...new Set(plaza.furniture.map(item => item.kind))].sort();
  let x = 22, y = 78;
  text([x, y + 14], 'Fixture key (white tick: orientation, dark tick: facing)', 10, true);
  for (const kind of kinds) {
    rect(x, y - 3, 8, 8, fixtureColors[kind] ?? '#705c49');
    const label = fixtureNames[kind] ?? kind; text([x + 12, y - 2], label, 9);
    x += 18 + label.length * 5.1;
    if (x > W - 130) { x = 22; y -= 15; }
  }
  text([22, 34], 'Diagnostics: blue = robot-center area / routes; red = keepout or clearance footprint; green = open space; gold = activity; purple = axes; dashed amber = module / reservation.', 10);
  text([22, 17], 'Building zoning: green residential, teal office, blue commercial, purple mixed-use. Magenta ticks mark doors. All panels use the same metric scale and crop.', 10);
  if (plaza.design?.architectural) text([22, 48], 'Architecture: dashed purple rooms; orange rails; green installed bays; red dots omitted bays. Shared paths: blue. Score ' +
    Math.round(plaza.design.composition.score.total) + '/100; ' + plaza.design.architectural.roomDecisions.map(decision => 'R' + decision.roomId + ' ' + decision.reason).join(', '), 9);
  return commands.join('\n');
}

/** Minimal vector PDF writer. Page content uses actual polygon paths and is resolution independent. */
export async function createPlazaPdf(dataset) {
  const objects = [null, '', '', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>', '<< /Type /ExtGState /ca 0.24 /CA 0.48 >>'];
  const pages = [];
  const sheets = dataset.plazas.length ? dataset.plazas : [null];
  for (const [i, plaza] of sheets.entries()) {
    const content = plaza ? pageCommands(plaza, dataset.metadata, i + 1, dataset.plazaCount) :
      'BT /F2 22 Tf 30 650 Td (No plazas generated for this city.) Tj ET';
    const raw = new TextEncoder().encode(content);
    const compressed = typeof CompressionStream === 'function';
    const bytes = compressed ? new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer()) : raw;
    const pageId = objects.length, streamId = pageId + 1;
    pages.push(pageId);
    objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + W + ' ' + H + '] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /ExtGState << /GS1 5 0 R >> >> /Contents ' + streamId + ' 0 R >>',
      ['<< /Length ' + bytes.length + (compressed ? ' /Filter /FlateDecode' : '') + ' >>\nstream\n', bytes, '\nendstream']);
  }
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = '<< /Type /Pages /Count ' + pages.length + ' /Kids [' + pages.map(id => id + ' 0 R').join(' ') + '] >>';
  const parts = ['%PDF-1.4\n'];
  let length = parts[0].length;
  const offsets = [0];
  for (let id = 1; id < objects.length; id++) {
    offsets.push(length);
    const object = [id + ' 0 obj\n', ...(Array.isArray(objects[id]) ? objects[id] : [objects[id]]), '\nendobj\n'];
    parts.push(...object);
    length += object.reduce((sum, part) => sum + (typeof part === 'string' ? part.length : part.byteLength), 0);
  }
  parts.push('xref\n0 ' + objects.length + '\n0000000000 65535 f \n' + offsets.slice(1).map(offset => String(offset).padStart(10, '0') + ' 00000 n \n').join('') +
    'trailer\n<< /Size ' + objects.length + ' /Root 1 0 R >>\nstartxref\n' + length + '\n%%EOF\n');
  return new Blob(parts, { type: 'application/pdf' });
}
