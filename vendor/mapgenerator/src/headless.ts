// SPDX-License-Identifier: LGPL-3.0-only
// Headless port of the pipeline in main_gui.ts, road_gui.ts, water_gui.ts,
// tensor_field_gui.ts and buildings.ts, upstream ProbableTrain/MapGenerator.
import Graph from './impl/graph';
import { RK4Integrator } from './impl/integrator';
import PolygonFinder from './impl/polygon_finder';
import StreamlineGenerator from './impl/streamlines';
import TensorField from './impl/tensor_field';
import WaterGenerator from './impl/water_generator';
import { random, seedRandom, randomState, restoreRandomState } from './random';
import Vector from './vector';
import { trimJunctionOvershoot } from './junctions';
import { extractBlocks } from './blocks';
import { reserveRadialCenters, excludeRoundaboutParks, planRadialCenters, excludeRadialBuildings } from './radial-centers';
import { createCivicInfrastructure, finishCivicInfrastructure } from './civic-infrastructure';

const numeric = (key, label, initial, min, max, step = 1) => ({ key, label, initial, min, max, step });
const toggle = (key, label, initial) => ({ key, label, initial });
export const parameterGroups = [
    { label: 'World and tensor', fields: [
        numeric('width', 'Width (m)', 1000, 350, 1800),
        numeric('height', 'Height (m)', 750, 350, 1800),
        toggle('smooth', 'Smooth tensor blending', false),
        numeric('radials', 'Radial fields', 1, 0, 6),
        numeric('grids', 'Extra grid fields', 0, 0, 8),
    ] },
    { label: 'Roads', fields: [
        numeric('mainSpacing', 'Main separation (m)', 400, 45, 800),
        numeric('majorSpacing', 'Major separation (m)', 100, 25, 350),
        numeric('minorSpacing', 'Minor separation (m)', 20, 10, 70),
        numeric('mainTest', 'Main collision distance (m)', 200, 5, 400),
        numeric('majorTest', 'Major collision distance (m)', 30, 5, 140),
        numeric('minorTest', 'Minor collision distance (m)', 15, 3, 60),
        numeric('mainLookahead', 'Main join lookahead (m)', 500, 15, 750),
        numeric('majorLookahead', 'Major join lookahead (m)', 200, 10, 400),
        numeric('minorLookahead', 'Minor join lookahead (m)', 40, 5, 150),
        numeric('simplifyTolerance', 'Road simplification tolerance (m)', 0.5, 0, 2, 0.1),
        numeric('step', 'RK4 step (m)', 1, 0.5, 2.5, 0.25),
        numeric('seedTries', 'Seed attempts', 300, 50, 600),
        numeric('joinangle', 'Join angle (radians)', 0.1, 0.01, 0.5, 0.01),
        numeric('collideEarly', 'Minor cross-family collision probability', 0, 0, 1, 0.05),
    ] },
    { label: 'Water and parks', fields: [
        toggle('water', 'Coast and river', true),
        numeric('coastNoiseSize', 'Coast noise scale (m)', 30, 10, 140),
        numeric('coastNoiseAngle', 'Coast noise rotation (°)', 20, 0, 50),
        numeric('riverNoiseSize', 'River noise scale (m)', 30, 10, 140),
        numeric('riverNoiseAngle', 'River noise rotation (°)', 20, 0, 50),
        numeric('riverSize', 'River buffer radius (m)', 30, 12, 60),
        numeric('riverBankSize', 'River bank offset (m)', 10, 0, 11),
        numeric('bigParks', 'Large parks', 2, 0, 12),
        numeric('smallParks', 'Small parks', 0, 0, 24),
        toggle('clusterParks', 'Cluster large parks', false),
        numeric('parkNoiseSize', 'Park noise scale (m)', 20, 5, 100),
        numeric('parkNoiseAngle', 'Park noise rotation (°)', 90, 0, 120),
    ] },
    { label: 'Building footprints', fields: [
        numeric('minArea', 'Subdivision target area (m²)', 50, 20, 400),
        numeric('shrinkSpacing', 'Block inset (m)', 4, 0, 10, 0.5),
        numeric('chanceNoDivide', 'Single-building preference', 0.05, 0, 1, 0.01),
        numeric('vacantLots', 'Empty lots', 0, 0, 1, 0.01),
    ] },
];
export const defaults = Object.fromEntries(parameterGroups.flatMap(group =>
    group.fields.map(field => [field.key, field.initial])));

function parameters(overrides) {
    return Object.fromEntries(parameterGroups.flatMap(group => group.fields.map(field => {
        const input = overrides[field.key];
        if (typeof field.initial === 'boolean') {
            return [field.key, typeof input === 'boolean' ? input : field.initial];
        }
        const { min, max, step } = field;
        const bounded = Number.isFinite(input) ? Math.max(min, Math.min(max, input)) : field.initial;
        return [field.key, Number((min + Math.round((bounded - min) / step) * step).toFixed(4))];
    })));
}

const point = (p: Vector) => ({ x: p.x, y: p.y });
const lines = (collection: Vector[][]) => collection.map(line => line.map(point));

function recommended(field, width, height, config) {
    const locations = [new Vector(width * 0.15, height * 0.15),
        new Vector(width * 0.85, height * 0.85),
        new Vector(width * 0.85, height * 0.15),
        new Vector(width * 0.15, height * 0.85)];
    const bases = [];
    const spawn = () => new Vector(width * (0.15 + random() * 0.7), height * (0.15 + random() * 0.7));
    function grid(p: Vector) {
        const size = width * (0.25 + random() * 0.75);
        const decay = random() * 50;
        const angle = random() * Math.PI / 2;
        field.addGrid(p, size, decay, angle);
        bases.push({ type: 'grid', center: point(p), size, decay, angle });
    }
    for (const p of locations) grid(p);
    for (let i = 0; i < config.radials; i++) {
        const p = spawn();
        const size = width * (0.1 + random() * 0.1);
        const decay = random() * 50;
        field.addRadial(p, size, decay);
        bases.push({ type: 'radial', center: point(p), size, decay });
    }
    for (let i = 0; i < config.grids; i++) grid(spawn());
    return bases;
}

function parksFrom(field, roads, step) {
    const graph = new Graph(roads, step);
    const finder = new PolygonFinder(graph.nodes, {
        maxLength: 20, minArea: 80, shrinkSpacing: 4, chanceNoDivide: 1,
    }, field);
    finder.findPolygons();
    return finder.polygons;
}

// The same pipeline exposed as reusable checkpoints for the experimental interface.
export async function createMapCheckpoints(seed: string, overrides: any = {}, progress?: (update: any) => void) {
    seedRandom(String(seed));
    const terrainConfig = parameters(overrides);
    let config = terrainConfig;
    const { width, height } = config;
    const origin = new Vector(-0.1 * width, -0.1 * height);
    const dimensions = new Vector(width * 1.2, height * 1.2);
    const field = new TensorField({
        globalNoise: false, noiseSizePark: config.parkNoiseSize, noiseAnglePark: config.parkNoiseAngle,
        noiseSizeGlobal: 30, noiseAngleGlobal: 20,
    });
    field.smooth = config.smooth;
    const bases = recommended(field, width, height, config);
    const minor = {
        dsep: config.minorSpacing, dtest: config.minorTest, dstep: config.step, dlookahead: config.minorLookahead, dcirclejoin: 5,
        joinangle: config.joinangle, seedTries: config.seedTries, simplifyTolerance: config.simplifyTolerance,
        pathIterations: 1.5 * Math.max(width, height) / config.step, collideEarly: config.collideEarly,
    };
    const integrator = new RK4Integrator(field, minor);
    const water = config.water ? new WaterGenerator(integrator, origin, dimensions, {
        ...minor, dsep: 20, dtest: 15, dlookahead: 40, collideEarly: 0,
        simplifyTolerance: 10, riverSize: config.riverSize, riverBankSize: config.riverBankSize,
        coastNoise: { noiseEnabled: config.coastNoiseAngle !== 0, noiseSize: config.coastNoiseSize, noiseAngle: config.coastNoiseAngle },
        riverNoise: { noiseEnabled: config.riverNoiseAngle !== 0, noiseSize: config.riverNoiseSize, noiseAngle: config.riverNoiseAngle },
    }, field) : null;
    if (water) {
        water.createCoast();
        water.createRiver();
    }
    const waterExclusions = [water?.seaPolygon ?? [], water?.riverPolygon ?? []];
    const protectedRoads = [...(water?.allStreamlinesSimple ?? []), ...(water?.riverSecondaryRoad?.length ? [water.riverSecondaryRoad] : [])];
    const repairCircularRings = !!overrides.repairCircularRings;
    const rebuildRadialGraph = !!overrides.rebuildRadialGraph;
    const upstreamCivicCenters = !!overrides.upstreamCivicCenters;
    const reservedCenters = overrides.designRadialCenters
        ? reserveRadialCenters(bases, waterExclusions, protectedRoads, width, height, true, repairCircularRings || upstreamCivicCenters, rebuildRadialGraph || upstreamCivicCenters) : null;
    if (reservedCenters) {
        const fields = field.getBasisFields();
        const reservedByIndex = new Map(reservedCenters.map(plan => [plan.baseIndex, plan]));
        for (let index = bases.length - 1; index >= 0; index--) {
            if (bases[index].type !== 'radial') continue;
            const plan = reservedByIndex.get(index);
            if (plan) {
                fields[index].centre = plan.center;
                bases[index].center = point(plan.center);
            } else {
                fields.splice(index, 1);
                bases.splice(index, 1);
            }
        }
    }
    const civic = upstreamCivicCenters && reservedCenters?.length
        ? createCivicInfrastructure(reservedCenters, field, width, height, waterExclusions, protectedRoads, config.step) : null;
    const civicReservations = civic?.districts.map(district => ({
        center: point(district.center), radius: district.radius, accessRadius: district.accessRadius,
        transitionRadius: district.transitionRadius, outerCollector: district.outerCollector,
        park: district.park.map(point), circularRoad: district.outer.map(point),
        plaza: { type: "Polygon", coordinates: [district.plazaBoundary, district.park].map(route => route.map(p => [p.x, p.y])) },
        reservation: district.reserved.map(point), transition: district.transition.map(point),
        portals: district.portals.map(portal => ({ node: point(portal.node), tip: point(portal.tip) })),
    }));
    progress?.({ message: 'Selecting large parks from the primary road graph', terrain: terrainSnapshot([]) });

    // Keep the generated grids for subsequent hierarchy levels, as in RoadGUI.
    async function network(params, previous, animate, onProgress?: (roads: Vector[][]) => void, prioritizeCivic = false) {
        const generator = new StreamlineGenerator(integrator, origin, dimensions, params);
        for (const existing of previous) if (existing) generator.addExistingStreamlines(existing);
        if (civic) generator.addCivicInfrastructure(civic, prioritizeCivic);
        const finished = generator.createAllStreamlines(animate);
        let count = 0;
        while (generator.update()) {
            if (onProgress && ++count % 16 === 0) onProgress(generator.allStreamlinesSimple);
        }
        await finished;
        return generator;
    }
    field.ignoreRiver = true;
    const main = await network({ ...minor, dsep: config.mainSpacing, dtest: config.mainTest, dlookahead: config.mainLookahead, collideEarly: 0 }, [water], false);
    const major = await network({ ...minor, dsep: config.majorSpacing, dtest: config.majorTest, dlookahead: config.majorLookahead, collideEarly: 0 }, [water, main], true);
    field.ignoreRiver = false;

    const majorNetwork = major.allStreamlinesSimple.concat(main.allStreamlinesSimple, ...(civic?.fixed ?? []));
    const candidates = excludeRoundaboutParks(parksFrom(field, majorNetwork, config.step), reservedCenters ?? []);
    function chooseBigParks(options) {
        if (options.length <= config.bigParks) return options;
        if (config.clusterParks) {
            const start = Math.floor(random() * (options.length - config.bigParks));
            return options.slice(start, start + config.bigParks);
        }
        return Array.from({ length: config.bigParks }, () => options[Math.floor(random() * options.length)]);
    }
    const terrainParks = chooseBigParks(candidates);
    field.parks = [...terrainParks];
    const terrainRandom = randomState();
    const coastal = water?.allStreamlinesSimple ?? [];
    const riverbank = water?.riverSecondaryRoad?.length ? [water.riverSecondaryRoad] : [];
    function tensorSnapshot() {
        const samples = [];
        const spacing = Math.max(19, Math.max(width, height) / 52);
        for (let x = spacing / 2; x < width; x += spacing) {
            for (let y = spacing / 2; y < height; y += spacing) {
                const pointInField = new Vector(x, y);
                const tensor = field.samplePoint(pointInField);
                samples.push({ point: point(pointInField), major: point(tensor.getMajor()), minor: point(tensor.getMinor()) });
            }
        }
        return { bases, samples, spacing };
    }
    function terrainSnapshot(parks: Vector[][]) {
      return {
        schema: 1, seed: String(seed), units: 'meters', width, height, settings: terrainConfig,
        origin: { x: 0, y: 0 }, generationBounds: { origin: point(origin), width: dimensions.x, height: dimensions.y },
        tensor: tensorSnapshot(), parks: { large: lines([...parks, ...(civic?.districts.map(district => district.park) ?? [])]), small: [] },
        ...(civicReservations && { civicReservations }),
        water: { coastline: (water?.coastline ?? []).map(point), sea: (water?.seaPolygon ?? []).map(point),
            river: (water?.riverPolygon ?? []).map(point) },
        roads: { main: [], major: [], minor: [], coastal: [], riverbank: [] },
        blockInset: 0, blocks: [], blockHoles: [], buildings: [], buildingHoles: [],
      };
    }
    const terrain = terrainSnapshot(terrainParks);
    let streetCity, streetRandom, buildingRoads, parcelExclusions;
    let radialCenters = [];
    async function streets(overrides: any = {}, report?: (update: any) => void) {
        config = parameters({ ...terrainConfig, ...overrides });
        restoreRandomState(terrainRandom);
        let bigParks = terrainParks;
        field.parks = [...bigParks];
        const preliminary = { main: lines(main.allStreamlinesSimple), major: lines(major.allStreamlinesSimple),
            minor: [], coastal: lines(coastal), riverbank: lines(riverbank) };
        if (civic) {
            preliminary.main.push(...lines(civic.fixed[0]));
            preliminary.major.push(...lines(civic.fixed[1]));
            preliminary.minor.push(...lines(civic.fixed[2]));
        }
        report?.({ message: 'Integrating neighborhood streets', roads: preliminary });
        const local = await network({ ...minor, dsep: config.minorSpacing, dtest: config.minorTest,
            dlookahead: config.minorLookahead, collideEarly: config.collideEarly }, [water, main, major], true,
            report ? roads => report({ message: 'Integrating neighborhood streets', roads: { ...preliminary, minor: [...preliminary.minor, ...lines(roads)] } }) : undefined, !!civic);

        const mainRoads = main.allStreamlinesSimple;
        const majorRoads = major.allStreamlinesSimple;
        const localRoads = local.allStreamlinesSimple;
        const allRoads = mainRoads.concat(majorRoads, localRoads);
        const { routes, trimmedEnds } = trimJunctionOvershoot(allRoads.concat(coastal, riverbank),
            allRoads.length, config.simplifyTolerance * 6);
        const [majorStart, localStart, coastalStart, riverbankStart] = [mainRoads.length,
            mainRoads.length + majorRoads.length, allRoads.length, allRoads.length + coastal.length];
        const finalCandidates = excludeRoundaboutParks(parksFrom(field, routes.slice(0, coastalStart), config.step), reservedCenters ?? []);
        if (!local.allStreamlinesSimple.length) bigParks = chooseBigParks(finalCandidates);
        let smallParks = finalCandidates.length && local.allStreamlinesSimple.length ? Array.from({ length: config.smallParks },
            () => finalCandidates[Math.floor(random() * finalCandidates.length)]) : [];
        let groups = [routes.slice(0, majorStart), routes.slice(majorStart, localStart),
            routes.slice(localStart, coastalStart), routes.slice(coastalStart, riverbankStart), routes.slice(riverbankStart)];
        radialCenters = [];
        const designRoundabouts = overrides.designRadialCenters ?? !!reservedCenters;
        let civicDiagnostics;
        if (civic) {
            report?.({ message: 'Reconciling civic approach centerlines and noding junctions' });
            const design = finishCivicInfrastructure(groups, civic);
            groups = design.groups;
            radialCenters = design.centers;
            civicDiagnostics = design.diagnostics;
            bigParks = excludeRoundaboutParks(bigParks, radialCenters);
            smallParks = excludeRoundaboutParks(smallParks, radialCenters);
        } else if (designRoundabouts && !upstreamCivicCenters) {
            report?.({ message: 'Building civic roundabouts and connecting approaches' });
            const design = planRadialCenters(bases, groups, waterExclusions, width, height, reservedCenters, !!overrides.repairCircularRings || repairCircularRings, !!overrides.rebuildRadialGraph || rebuildRadialGraph);
            groups = design.groups;
            radialCenters = design.centers;
            bigParks = excludeRoundaboutParks(bigParks, radialCenters);
            smallParks = excludeRoundaboutParks(smallParks, radialCenters);
        }
        const centralDisks = radialCenters.map(center => center.outer);
        field.parks = bigParks.concat(smallParks, centralDisks);
        streetRandom = randomState();
        buildingRoads = radialCenters.length ? groups.flat() : allRoads.concat(coastal, riverbank);
        report?.({ message: 'Extracting street blocks' });
        parcelExclusions = [...bigParks, ...smallParks, ...centralDisks, water?.seaPolygon ?? [], water?.riverPolygon ?? []];
        const blocks = extractBlocks(groups.flat(), parcelExclusions);
        streetCity = { ...terrain, settings: config, tensor: tensorSnapshot(),
            parks: { large: lines([...bigParks, ...radialCenters.map(center => center.park)]), small: lines(smallParks) },
            roads: { main: lines(groups[0]), major: lines(groups[1]), minor: lines(groups[2]), coastal: lines(groups[3]), riverbank: lines(groups[4]) },
            ...(designRoundabouts && { radialCenters: radialCenters.map(center => ({
                center: point(center.center), radius: center.radius, parkRadius: center.parkRadius,
                transitionRadius: center.transitionRadius, fieldSize: center.fieldSize, roundabout: center.roundabout,
                outer: center.outer.map(point), park: center.park.map(point), paths: lines(center.paths),
                approaches: center.approaches.map(point),
                ...(center.smoothApproaches && { smoothApproaches: true }),
                ...(center.rebuiltGraph && { rebuiltGraph: true, outerCollector: center.outerCollector, repairedEndpoints: center.repairedEndpoints }),
                ...(center.upstream && { upstream: true, accessRadius: center.accessRadius }),
                ...(center.observedRadius !== undefined && { observedRadius: center.observedRadius }),
            })) }),
            blocks: lines(blocks.map(block => block.shell)), blockHoles: blocks.map(block => lines(block.holes)),
            ...(civicDiagnostics && { civicDiagnostics }),
            development: { trimmedEnds },
        };
        return streetCity;
    }

    // The refinement checkpoint supplies the actual post-normalization street
    // centerlines. Keep the native tensor and park fields, but derive parcels
    // from this same network instead of the old display-independent graph.
    function refineParcelNetwork(roads: number[][][]) {
        if (!streetCity) throw new Error('Generate streets first.');
        const refined = roads.map(route => route.map(([x, y]) => new Vector(x, y)));
        const parkBoundaries = [...streetCity.parks.large, ...streetCity.parks.small]
            .map(points => points.map(({ x, y }) => new Vector(x, y)))
            .filter(points => points.length >= 3)
            .map(points => points[0].x === points[points.length-1].x && points[0].y === points[points.length-1].y ? points : [...points,new Vector(points[0].x,points[0].y)]);
        buildingRoads = refined.concat(parkBoundaries);
        const blocks = extractBlocks(buildingRoads, parcelExclusions);
        streetCity.blocks = lines(blocks.map(block => block.shell));
        streetCity.blockHoles = blocks.map(block => lines(block.holes));
        return streetCity;
    }

    async function buildings(overrides = {}, report?: (update: any) => void) {
        if (!streetCity) throw new Error('Generate streets before buildings.');
        const settings = parameters({ ...streetCity.settings, ...overrides });
        restoreRandomState(streetRandom);
        // Feed the original building finder the streamlines before the display junction cleanup.
        report?.({ message: 'Finding building properties' });
        const graph = new Graph(buildingRoads, settings.step, true);
        const lots = new PolygonFinder(graph.nodes, { maxLength: 20, minArea: settings.minArea,
            shrinkSpacing: settings.shrinkSpacing, chanceNoDivide: settings.chanceNoDivide }, field);
        lots.findPolygons();
        await lots.shrink(false);
        report?.({ message: 'Subdividing building footprints' });
        await lots.divide(false, report ? shapes => report({ message: 'Subdividing building footprints', buildings: lines(shapes) }) : undefined);
        const footprintLots = excludeRadialBuildings(lots.footprintLots, radialCenters);
        // Apply vacancy after subdivision so the remaining footprints keep their original shape.
        const occupied = settings.vacantLots === 0 ? footprintLots :
            footprintLots.filter(() => random() >= settings.vacantLots);
        const buildings = occupied.flat();
        const singleBuilding = occupied.filter(lot => lot.length === 1).length;

        return {
            ...streetCity, settings,
            buildings: lines(buildings), buildingHoles: buildings.map(() => []),
            development: { blocks: streetCity.blocks.length, buildingLots: footprintLots.length, occupied: occupied.length,
                singleBuilding, subdivided: occupied.length - singleBuilding,
                vacant: footprintLots.length - occupied.length, trimmedEnds: streetCity.development.trimmedEnds },
        };
    }
    return { terrain, streets, buildings, refineParcelNetwork };
}

let active = false;
export async function generateMap(seed: string, overrides = {}) {
    if (active) throw new Error('MapGenerator runs one seed at a time per module instance.');
    active = true;
    try {
        const session = await createMapCheckpoints(seed, overrides);
        await session.streets({ designRadialCenters: (overrides as any).designRadialCenters, repairCircularRings: (overrides as any).repairCircularRings, rebuildRadialGraph: (overrides as any).rebuildRadialGraph, upstreamCivicCenters: (overrides as any).upstreamCivicCenters });
        return await session.buildings();
    } finally {
        active = false;
    }
}
export { generateParkStreamlines } from './park-lab';
