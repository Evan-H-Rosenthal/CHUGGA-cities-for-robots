import { poseOnRun } from './plaza-architecture.js';
import { line, nearPoint, point } from '../geometry/geometry.js';

const offset = (at, vector, distance) => at.map((value, i) => value + vector[i] * distance);
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];

const paletteFamilies = [
  { id: 'warm-timber', name: 'Warm timber', treeWell: { shape: 'square', size: 1.5 }, canopyDiameter: 4.3, tableShape: 'round',
    material: 'timber', bench: '#91674b', table: '#ae8053', planter: '#807868', metal: '#56615b' },
  { id: 'civic-stone', name: 'Civic stone', treeWell: { shape: 'round', size: 1.7 }, canopyDiameter: 4.5, tableShape: 'square',
    material: 'stone', bench: '#908b7e', table: '#a0998b', planter: '#8e9381', metal: '#52616c' },
  { id: 'painted-steel', name: 'Painted steel', treeWell: { shape: 'square', size: 1.4 }, canopyDiameter: 4.1, tableShape: 'square',
    material: 'painted-steel', bench: '#68786b', table: '#777e74', planter: '#878c70', metal: '#46616a' },
];

export function selectPalette(archetype, random) {
  const preferred = archetype === 'public-square' || archetype === 'office-forecourt' ? [1, 2, 0] :
    archetype === 'commercial-terrace' ? [2, 0, 1] : [0, 2, 1];
  const family = paletteFamilies[preferred[Math.floor(random() * preferred.length)]];
  const style = (kind, color, material = family.material) => ({ id: family.id + '-' + kind, material, color });
  return {
    id: family.id, name: family.name, treeWell: { ...family.treeWell }, canopyDiameter: family.canopyDiameter,
    tableShape: family.tableShape,
    styles: {
      tree: style('tree-well', family.planter, 'masonry'),
      bench: style('bench', family.bench), tableSet: style('table-set', family.table),
      planter: style('planter', family.planter, 'masonry'),
      bikeRack: style('bike-rack', family.metal, 'metal'), bollard: style('bollard', family.metal, 'metal'),
      trashBin: style('trash-bin', family.metal, 'metal'), streetlight: style('lamp', family.metal, 'metal'),
      sign: style('sign', family.metal, 'metal'), kiosk: style('kiosk', family.table),
      sculpture: style('sculpture', family.planter, 'stone'), fountain: style('fountain', '#5f9cae', 'stone'),
      default: style('fixture', family.metal, 'metal'),
    },
  };
}

function pose(frame, u = 0, v = 0, facing = null) {
  const inward = facing ?? frame.inward;
  const tangent = facing ? [inward[1], -inward[0]] : frame.tangent;
  return { center: offset(offset(frame.at, frame.tangent, u), frame.inward, v), tangent, inward,
    role: frame.role ?? 'activity', use: frame.use };
}
const item = (kind, frame, u, v, facing) => ({ kind, site: pose(frame, u, v, facing) });

function frontageQuality(run, type) {
  const commercial = run.use === 'mixed-use' || run.use === 'commercial';
  if (type === 'dining-terrace') return commercial ? 1 : run.role === 'wall' ? 0.72 : run.role === 'street' ? 0.62 : 0.35;
  if (type === 'amenity-station') return run.role === 'street' || run.role === 'wall' ? 0.9 : 0.35;
  return run.role === 'street' || run.role === 'wall' ? 0.95 : 0.65;
}

function frontageFrames(architecture, minimumLength, type, curved = false) {
  const runs = architecture.runs.filter(run => run.length >= minimumLength && (curved || !run.curved));
  const ranked = runs.map(run => ({ run, score: frontageQuality(run, type) + Math.min(0.2, run.length / 150) }))
    .sort((a, b) => b.score - a.score);
  return ranked.slice(0, 4).flatMap(({ run, score }) => {
    const margin = minimumLength / 2;
    const start = margin, end = run.length - margin;
    const fractions = run.curved && run.length > 35 ? [0.12, 0.36, 0.62, 0.86, 0.5] : [0.5, 0.22, 0.78];
    return fractions.map(fraction => {
      const station = start + (end - start) * fraction;
      return { frame: poseOnRun(run, station), run, station, score };
    });
  });
}

function interiorFrames(design, architecture) {
  return design.anchors.flatMap(anchor => [
    { ...anchor, role: 'activity' },
    { ...anchor, role: 'activity', tangent: architecture.frame.tangent, inward: architecture.frame.inward },
  ]).slice(0, 6);
}

function treeRows(architecture, design, palette) {
  const variants = [
    { count: design.context.area >= 250 ? 5 : 4, benches: true },
    { count: 3, benches: true }, { count: 3, benches: false },
    { count: 2, benches: true }, { count: 2, benches: false },
  ];
  const spacing = 5.2;
  return variants.flatMap(({ count, benches }, variant) => {
    const span = (count - 1) * spacing;
    return frontageFrames(architecture, span + 2, 'tree-row', true).map(({ run, station, score }) => {
      const setback = run.role === 'wall' ? 1.9 : palette.treeWell.size / 2 + 0.45;
      const sites = [];
      for (let i = 0; i < count; i++) {
        const at = station - span / 2 + i * spacing;
        const frame = poseOnRun(run, at);
        sites.push(item('tree', frame, 0, setback));
        if (benches && i + 1 < count) sites.push(item('bench', poseOnRun(run, at + spacing / 2), 0, setback));
      }
      return { type: 'tree-row', variant: count + '-trees' + (benches ? '-integrated-seating' : ''), sites,
        axis: poseOnRun(run, station).tangent, alignment: 1, suitability: score, rank: 5 - variant,
        curved: run.curved };
    });
  });
}

function diningTerraces(architecture, design) {
  const sizes = design.context.area >= 145 ? [[2, 2], [3, 1], [2, 1]] : [[2, 1]];
  return sizes.flatMap(([columns, rows], variant) => {
    const span = (columns - 1) * 3.2;
    const frames = [
      ...frontageFrames(architecture, span + 3, 'dining-terrace').map(({ frame, score }) => ({ frame, score, edge: true })),
      ...interiorFrames(design, architecture).map(frame => ({ frame, score: 0.78, edge: false })),
    ];
    return frames.map(({ frame, score, edge }) => {
      const sites = [];
      for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
        sites.push(item('tableSet', frame, (column - (columns - 1) / 2) * 3.2,
          (edge ? 2.05 : -(rows - 1) * 1.6) + row * 3.2));
      }
      return { type: 'dining-terrace', variant: columns + '-by-' + rows + '-tables', sites,
        axis: frame.tangent, alignment: edge ? 1 : 0.95, suitability: score, rank: 3 - variant };
    });
  });
}

function seatingIslands(architecture, design) {
  const frames = [
    ...interiorFrames(design, architecture),
    ...frontageFrames(architecture, 6, 'seating-island').map(({ frame }) => ({ ...frame,
      at: offset(frame.at, frame.inward, 2.05) })),
  ];
  return [true, false].flatMap((tree, variant) => frames.map(frame => ({
    type: 'seating-island', variant: tree ? 'shaded-bench-pair' : 'planter-bench-pair',
    sites: [item(tree ? 'tree' : 'planter', frame, 0, 0),
      item('bench', frame, -2.05, 0, frame.tangent.map(v => -v)),
      item('bench', frame, 2.05, 0, frame.tangent)],
    axis: frame.tangent, alignment: 0.95, suitability: 0.95, rank: 2 - variant,
  })));
}

function amenityStations(architecture, design, kiosk) {
  const commercial = design.context.uses.commercial > 0.1 || design.archetype === 'office-forecourt';
  const variants = [
    ...(kiosk ? [{ name: 'kiosk-service-pair', length: 8, fixtures: [['kiosk', -1.8, 1.65], ['tableSet', 2.2, 1.9], ['trashBin', 4.1, 0.65]] }] : []),
    ...(commercial ? [
      { name: 'bike-bank-and-bin', length: 7.4, fixtures: [['bikeRack', -1.35, 1.25], ['bikeRack', 1.35, 1.25], ['trashBin', 3.0, 0.6]] },
      { name: 'rack-and-bin', length: 4.5, fixtures: [['bikeRack', -0.8, 1.25], ['trashBin', 1.3, 0.6]] },
    ] : []),
    { name: 'bench-planter-and-bin', length: 5.8, fixtures: [['bench', 0, 0.55], ['planter', -1.95, 0.55], ['trashBin', 1.6, 0.55]] },
    { name: 'bench-and-bin', length: 3.6, fixtures: [['bench', -0.65, 0.55], ['trashBin', 1.15, 0.55]] },
  ];
  return variants.flatMap((variant, index) => frontageFrames(architecture, variant.length, 'amenity-station')
    .filter(({ run }) => run.role !== 'edge' && (!variant.name.includes('rack') || run.role === 'street'))
    .map(({ frame, score }) => ({
      type: 'amenity-station', variant: variant.name, sites: variant.fixtures.map(([kind, u, v]) => item(kind, frame, u, v)),
      axis: frame.tangent, alignment: 1, suitability: score + Math.max(0, 0.2 - Math.min(15,
        ...design.circulation.doorAnchors.map(at => distance(frame.at, at))) / 75), rank: variants.length - index,
    })));
}

function framingArrangements(design, architecture, vehicleEntries = []) {
  const entryPoints = [
    ...design.circulation.portals.map(at => ({ at, role: 'street' })),
    ...design.circulation.doorAnchors.map(at => ({ at, role: 'wall' })),
  ];
  const frames = entryPoints.flatMap(({ at: portal, role }) => {
    const frontages = architecture.runs.filter(run => run.role === role);
    const choices = frontages.map(run => {
      const [, at] = nearPoint(point(portal), line(run.coordinates));
      const piece = run.pieces.map((piece, i) => ({ i, distance: line([piece.a, piece.b]).distance(point(at)) }))
        .sort((a, b) => a.distance - b.distance)[0];
      const segment = run.pieces[piece.i];
      const station = run.stations[piece.i] + Math.max(0, Math.min(distance(segment.a, segment.b), dot(at.map((v, axis) => v - segment.a[axis]), segment.tangent)));
      return { frame: poseOnRun(run, station), distance: distance(portal, at) };
    }).sort((a, b) => a.distance - b.distance);
    return choices[0]?.distance < 4 ? [choices[0].frame] : [];
  }).slice(0, 8);
  const planters = frames.map(frame => ({
    type: 'entrance-framing', variant: 'paired-planters',
    sites: [-2.15, 2.15].map(u => item('planter', frame, u, 1.5, frame.tangent)),
    axis: frame.tangent, alignment: 1, suitability: 0.95, rank: 1,
  }));
  // A curb ramp is the point where vehicles could mount the pedestrian realm.
  // Four posts across its extended axis leave 1.64 m clear between each pair.
  const barriers = vehicleEntries.flatMap(({ curb, towardCrossing }) => {
    const inward = towardCrossing.map(value => -value);
    const tangent = [-inward[1], inward[0]];
    return [3.2, 4.1].map(setback => {
      const frame = { at: offset(curb, inward, setback), tangent, inward, role: 'street' };
      return { type: 'entrance-framing', variant: 'vehicle-barrier-at-ramp',
        sites: [-2.79, -0.93, 0.93, 2.79].map(u => item('bollard', frame, u, 0)),
        axis: tangent, alignment: 1, suitability: 1, rank: 3 };
    });
  });
  return [...barriers, ...planters];
}

function landmarkEnsembles(design, architecture, landmark) {
  if (!landmark) return [];
  const centers = [design.focalAt, ...design.anchors.map(anchor => anchor.at)].filter(Boolean).slice(0, 4);
  const frames = centers.flatMap(at => [{ ...architecture.frame, at, role: 'activity' },
    { tangent: architecture.frame.inward, inward: architecture.frame.tangent.map(v => -v), at, role: 'activity' }]);
  const spacing = landmark === 'fountain' ? 4.0 : 3.1;
  return [true, false].flatMap((benches, variant) => frames.map(frame => ({
    type: 'landmark-ensemble', variant: landmark + (benches ? '-with-seating' : '-with-planters'),
    sites: [item(landmark, frame, 0, 0),
      item(benches ? 'bench' : 'planter', frame, -(benches ? spacing : spacing - 0.7), 0, frame.tangent),
      item(benches ? 'bench' : 'planter', frame, benches ? spacing : spacing - 0.7, 0, frame.tangent.map(v => -v))],
    axis: frame.tangent, alignment: 1, suitability: 1, rank: 2 - variant,
  })));
}

export function moduleProposals(type, architecture, design, palette, options) {
  const proposals = {
    'tree-row': treeRows,
    'dining-terrace': diningTerraces,
    'seating-island': seatingIslands,
    'amenity-station': (a, d) => amenityStations(a, d, options.kiosk),
    'entrance-framing': (a, d) => framingArrangements(d, a, options.vehicleEntries),
    'landmark-ensemble': (a, d) => landmarkEnsembles(d, a, options.landmark),
  }[type](architecture, design, palette);
  return proposals.sort((a, b) => b.rank - a.rank || b.suitability - a.suitability);
}

export function compositionPrograms(design, options) {
  const { archetype, context: { area, uses } } = design;
  const big = area >= 200;
  const publicRow = Array.from({ length: options.circular ? Math.min(5, Math.max(3, Math.floor(area / 260))) : area >= 420 ? 2 : 1 }, () => 'tree-row');
  const programs = {
    'residential-courtyard': [['seating-island', 'amenity-station'], ['tree-row', 'seating-island'], ['entrance-framing', 'amenity-station'], ['tree-row']],
    'commercial-terrace': [['dining-terrace', 'tree-row', 'amenity-station'], ['tree-row', 'dining-terrace'], ['dining-terrace', 'entrance-framing'], ['amenity-station']],
    'office-forecourt': [['tree-row', 'entrance-framing', 'amenity-station'], ['tree-row', 'seating-island'], ['entrance-framing', 'amenity-station'], ['seating-island']],
    'public-square': [[...publicRow, 'seating-island', ...(uses.commercial > 0.1 ? ['dining-terrace'] : []), 'entrance-framing'],
      ['seating-island', ...publicRow, ...(options.circular ? ['seating-island', 'amenity-station'] : [])], [...publicRow, 'amenity-station'], options.circular ? [...publicRow, 'seating-island', 'entrance-framing'] : ['seating-island', 'entrance-framing']],
    'pocket-plaza': [['seating-island'], [uses.commercial > 0.2 ? 'dining-terrace' : 'tree-row'], ['amenity-station'], ['entrance-framing']],
    'pedestrian-thoroughfare': [['tree-row', 'amenity-station'], ['entrance-framing', 'tree-row'], ['amenity-station'], ['entrance-framing']],
  }[archetype];
  return programs.slice(0, 4).map((program, i) => {
    const selected = big ? program : program.slice(0, 2);
    return options.landmark && i <= 1 ? ['landmark-ensemble', ...selected] : selected;
  });
}

export function programSuitability(archetype, type) {
  const preferred = {
    'residential-courtyard': ['seating-island', 'tree-row', 'amenity-station'],
    'commercial-terrace': ['dining-terrace', 'amenity-station', 'tree-row'],
    'office-forecourt': ['tree-row', 'entrance-framing', 'amenity-station', 'landmark-ensemble'],
    'public-square': ['tree-row', 'seating-island', 'landmark-ensemble', 'entrance-framing'],
    'pocket-plaza': ['seating-island', 'amenity-station', 'tree-row'],
    'pedestrian-thoroughfare': ['tree-row', 'entrance-framing', 'amenity-station'],
  }[archetype];
  const rank = preferred.indexOf(type);
  return rank < 0 ? 0.64 : 1 - rank * 0.06;
}
