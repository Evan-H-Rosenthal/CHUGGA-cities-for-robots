import { cleanArea, empty, intersection, line, lines, point, polygons, subtract, union, xy } from './geometry.js';
import { poseOnRun } from './plaza-architecture.js';
import { retainRoutes } from './plaza-furniture.js';
import { seededRandom } from '../../streets/geometry.js';

const offset = (at, v, d) => at.map((value, i) => value + v[i] * d);
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];

function fixture(kind, frame, u = 0, v = 0, extra = {}) {
  return { kind, site: { center: offset(offset(frame.at, frame.tangent, u), frame.inward, v),
    tangent: frame.tangent, inward: frame.inward, role: frame.role, use: frame.use }, ...extra };
}

function proposal(type, variant, frame, sites) {
  return { type, variant, axis: frame.tangent, sites, alignment: 1, suitability: 1, rank: 1 };
}

function sectionThrough(shape, center, tangent) {
  const slice = line([offset(center, tangent, -25), offset(center, tangent, 25)]);
  return lines(intersection(shape, slice)).find(part => part.isWithinDistance(point(center), 0.03));
}

// Select complete vehicle barriers across physically constrained pedestrian
// mouths, rather than scattering posts next to ordinary building entrances.
export function vehicleBarrierProposals(shape, walk, architecture, findBuilding) {
  const barriers = [];
  for (const run of architecture.runs.filter(run => run.role === 'street' && run.length >= 2.5 && !run.curved)) {
    for (const fraction of [0.5, 0.25, 0.75]) {
      const mouth = poseOnRun(run, run.length * fraction);
      for (const depth of [0.85, 1.65, 2.5]) {
        const center = offset(mouth.at, mouth.inward, depth);
        if (!shape.covers(point(center)) || !shape.covers(point(offset(center, mouth.inward, 2.5)))) continue;
        const crossSection = sectionThrough(walk, center, mouth.tangent);
        if (!crossSection) continue;
        const width = crossSection.getLength();
        if (width < 3 || width > 18) continue;
        const ends = [xy(crossSection.getStartPoint().getCoordinate()), xy(crossSection.getEndPoint().getCoordinate())];
        // Both sides must actually terminate at an obstacle. At least one
        // should be a facade, making this an entrance into a bounded space.
        if (ends.some(end => !shape.isWithinDistance(point(end), 0.35))) continue;
        if (ends.some(end => walk.covers(point(offset(end, mouth.tangent,
          dot(end.map((v, i) => v - center[i]), mouth.tangent) > 0 ? 0.45 : -0.45))))) continue;
        if (!ends.some(end => findBuilding(point(end), 0.7).some(building => building.shape.isWithinDistance(point(end), 0.7)))) continue;
        const midpoint = ends[0].map((value, i) => (value + ends[1][i]) / 2);
        if (barriers.some(barrier => distance(barrier.center, midpoint) < 0.35)) continue;
        const frame = { ...mouth, at: midpoint, role: 'street' };
        const count = Math.max(2, Math.floor(width / 1.8));
        const span = (count - 1) * 1.8;
        if (width - span < 0.5 || (width - span) / 2 > 1.8) continue;
        barriers.push({ center: midpoint, proposal: { ...proposal('vehicle-barrier', 'bounded-street-mouth', frame,
          Array.from({ length: count }, (_, i) => fixture('bollard', frame, i * 1.8 - span / 2))), mouthCenter: midpoint } });
      }
    }
  }
  return barriers.map(barrier => barrier.proposal);
}

function activityBays(shape, available, architecture, design, findCurb) {
  const bays = [];
  const add = (frame, priority) => {
    if (!available.covers(point(frame.at))) return;
    const clearance = available.getBoundary().distance(point(frame.at));
    if (clearance < 0.85) return;
    const streetFacing = frame.role === 'street' || findCurb(point(frame.at), 9)
      .some(curb => curb.isWithinDistance(point(frame.at), 9));
    bays.push({ frame, clearance, priority: priority + Math.min(3, clearance) + (streetFacing ? 1.8 : 0), streetFacing });
  };
  for (const run of architecture.runs.filter(run => run.length >= 3.5)) {
    const count = Math.max(1, Math.floor(run.length / 6.5));
    for (let i = 0; i < count; i++) {
      const pose = poseOnRun(run, run.length * (i + 0.5) / count);
      for (const depth of [1.45, 2.8, 4.5, 6.0]) {
        add({ ...pose, at: offset(pose.at, pose.inward, depth) }, run.role === 'street' ? 3 : run.role === 'wall' ? 2 : 0.5);
      }
    }
  }
  for (const anchor of design.anchors) add(anchor, 1.5);
  const frame = architecture.frame;
  const origin = xy(shape.getInteriorPoint().getCoordinate());
  const coords = shape.getCoordinates().map(xy);
  const extent = vector => coords.map(at => dot(at.map((value, i) => value - origin[i]), vector));
  const u = extent(frame.tangent), v = extent(frame.inward);
  for (let i = Math.ceil(Math.min(...u) / 5.5); i <= Math.floor(Math.max(...u) / 5.5); i++) {
    for (let j = Math.ceil(Math.min(...v) / 5.5); j <= Math.floor(Math.max(...v) / 5.5); j++) {
      const at = offset(offset(origin, frame.tangent, i * 5.5), frame.inward, j * 5.5);
      add({ ...frame, at, role: 'activity' }, 0);
    }
  }
  const selected = [];
  for (const bay of bays.sort((a, b) => b.priority - a.priority)) {
    if (selected.every(other => distance(other.frame.at, bay.frame.at) >= 4.4)) selected.push(bay);
  }
  return selected;
}

function bayProgram(bay, design, random) {
  const f = bay.frame;
  const publicBay = bay.streetFacing && bay.clearance >= 1.4 ||
    design.archetype === 'public-square' || design.archetype === 'office-forecourt';
  const commercial = f.use === 'commercial' || f.use === 'mixed-use' || design.archetype === 'commercial-terrace';
  const treeAndSeats = [
    proposal('tree-row', 'tree-and-bench-row', f, [fixture('tree', f, -2.6), fixture('bench', f), fixture('tree', f, 2.6)]),
    proposal('seating-island', 'tree-and-bench', f, [fixture('tree', f, -1.5), fixture('bench', f, 1.25)]),
  ];
  const dining = proposal('dining-terrace', 'paired-tables', f, [fixture('tableSet', f, -1.65), fixture('tableSet', f, 1.65)]);
  const seating = [
    proposal('seating-island', 'paired-seating-and-planter', f, [fixture('bench', f, -1.85), fixture('planter', f), fixture('bench', f, 1.85)]),
    proposal('amenity-station', 'bench-and-planter', f, [fixture('bench', f, -1.05), fixture('planter', f, 1.15)]),
    proposal('amenity-station', 'bench-and-lamp', f, [fixture('bench', f, -0.85), fixture('streetlight', f, 1.05)]),
  ];
  const amenity = proposal('amenity-station', 'bike-bank', f, [fixture('bikeRack', f, -1.2), fixture('bikeRack', f, 1.2)]);
  const programs = publicBay
    ? (commercial || random() < 0.35 ? [dining, ...treeAndSeats, ...seating, amenity] : [...treeAndSeats, ...seating, dining, amenity])
    : [...seating, ...treeAndSeats, ...(commercial ? [dining] : [])];
  return { profile: publicBay ? 'public' : 'neighborhood', programs };
}

// Retain the archetype composition, then allocate additional complete modules
// to distinct metric activity bays. Local street exposure and available depth
// determine the fixtures, even within a predominantly residential courtyard.
export function refineOrdinaryComposition({ shape, context, selected, architecture, design, findBuilding, findCurb, seed, validate }) {
  const random = seededRandom(seed + ':activity-bays');
  const modules = [];
  let clearance = context.clearance, physicalArea = context.existingArea, operatingArea = context.existingArea;
  const area = shape.getArea();
  const audit = { rejections: {}, proposalsTested: 0, proposalsAccepted: 0 };
  const committed = [];
  const reject = reason => {
    audit.rejections[reason] = (audit.rejections[reason] ?? 0) + 1;
    return false;
  };
  function commit(candidate) {
    if (!candidate) return false;
    if (physicalArea + candidate.physicalArea > area * 0.15 || operatingArea + candidate.operatingArea > area * 0.22)
      return reject('composition-coverage-budget');
    if (modules.some(other => other.boundary.intersects(candidate.boundary) || other.reservation.intersects(candidate.reservation)))
      return reject('module-conflict');
    if (candidate.nextClearance && candidate.items.some(item => {
      const spacing = { streetlight: 9, tree: 3.2, bikeRack: 5 }[item.kind];
      return spacing && [...context.adjacentStreet, ...committed].some(other =>
        other.kind === item.kind && distance(item.center, other.center) < spacing);
    })) return reject('fixture-spacing');
    const next = candidate.nextClearance ?? retainRoutes(clearance, candidate.occupied);
    if (!next) return reject('composition-clearance');
    modules.push(candidate);
    committed.push(...candidate.items);
    clearance = next;
    physicalArea += candidate.physicalArea;
    operatingArea += candidate.operatingArea;
    return true;
  }
  const current = (extra = {}) => ({ ...context, earlier: [...context.earlier, ...committed], clearance,
    audit, civicComposition: true, ...extra });
  const protectedMouths = [];
  for (const barrier of vehicleBarrierProposals(shape, context.walk, architecture, findBuilding)) {
    if (protectedMouths.some(at => distance(at, barrier.mouthCenter) < 5)) continue;
    // The physical posts may cross the generic corridor mask; the actual
    // walking/robot connectivity test, crossing and entrance keepouts still apply.
    if (commit(validate(barrier, current({ protectedSpace: empty }), seed + ':barrier:' + modules.length)))
      protectedMouths.push(barrier.mouthCenter);
  }
  for (const candidate of selected.modules) commit(candidate);
  const available = cleanArea(subtract(intersection(shape, context.walk), context.protectedSpace));
  for (const [i, bay] of activityBays(shape, available, architecture, design, findCurb).entries()) {
    const { profile, programs } = bayProgram(bay, design, random);
    for (const candidate of programs) {
      if (commit(validate(candidate, current({ profile }), seed + ':bay:' + i + ':' + candidate.variant))) break;
    }
  }
  return { ...selected, modules, clearance, physicalArea, operatingArea, audit,
    supplementalModules: Math.max(0, modules.length - selected.modules.length) };
}
