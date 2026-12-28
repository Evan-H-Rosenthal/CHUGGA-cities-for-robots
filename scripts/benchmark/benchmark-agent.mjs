import { Session } from 'node:inspector';
import { performance } from 'node:perf_hooks';
import { createSimulation } from '../../experiments/agents/index.js';

const ticks = Number(process.argv.slice(2).find(value => !value.startsWith('--')) ?? 2000);
if (!Number.isSafeInteger(ticks) || ticks < 1) throw new Error('Enter a positive whole tick count');
const profileCPU = process.argv.includes('--profile');
const settings = { width: 780, height: 632, profile: 'mixed' };

for (const seed of ['42', '99', '300']) {
  const simulation = createSimulation(seed, settings);
  const session = profileCPU && seed === '42' ? new Session() : null;
  session?.connect();
  const post = method => new Promise((resolve, reject) => session.post(method, (error, result) =>
    error ? reject(error) : resolve(result)));
  if (session) {
    await post('Profiler.enable');
    await post('Profiler.start');
  }

  const start = performance.now();
  for (let i = 0; i < ticks; i++) simulation.step();
  const elapsed = performance.now() - start;
  const profiles = session ? (await post('Profiler.stop')).profile : null;
  session?.disconnect();

  const { areas, parcels, population, terrain, diagnostics } = simulation.summary();
  const dryArea = settings.width * settings.height - areas.water;
  const developed = areas.road + areas.residential + areas.commercial + areas.industrial + areas.park;
  const formats = {};
  for (const format of ['raster', 'vector']) {
    const started = performance.now();
    simulation.snapshot(format);
    formats[format] = +(performance.now() - started).toFixed(1);
  }
  console.log(JSON.stringify({
    seed, terrain, ticks, settings, seconds: +(elapsed / 1000).toFixed(2),
    ticksPerSecond: +(ticks * 1000 / elapsed).toFixed(1),
    dryCoverPercent: +(100 * developed / dryArea).toFixed(1),
    residentialPercent: +(100 * areas.residential / dryArea).toFixed(1),
    parcels, population, diagnostics, snapshotMs: formats,
    cp: {
      residentialAroundResidential: simulation.evaluate('residential', 'residential', 48.768),
      commercialNearRoad: simulation.evaluate('commercial', 'road', 48.768),
    },
  }));
  if (profiles) {
    const largest = profiles.nodes.filter(node => node.hitCount).sort((a, b) => b.hitCount - a.hitCount).slice(0, 12);
    console.log(JSON.stringify(largest.map(({ callFrame, hitCount }) =>
      ({ function: callFrame.functionName, file: callFrame.url.split('/').at(-1), samples: hitCount }))));
  }
}
