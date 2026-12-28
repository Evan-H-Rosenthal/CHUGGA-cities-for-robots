import { createSimulation } from '../../experiments/agents/index.js';

let simulation;
let runId = 0;
let format = 'raster';
let timer;
let tick = 0;
let speed = 15;
let target = 0;
let mode = 'paused';
let selection;
let startedAt = 0;
let startedTick = 0;
let nextTickAt = 0;
let lastReport = 0;
let completedRate = 0;

function measuredRate() {
  const elapsed = performance.now() - startedAt;
  return elapsed > 0 && startedAt ? (tick - startedTick) * 1000 / elapsed : 0;
}

function report(type, state) {
  const ticksPerSecond = mode === 'paused' ? completedRate : measuredRate();
  postMessage({ type, runId, state, mode, target, ticksPerSecond });
}

function frame() {
  lastReport = performance.now();
  const state = simulation.snapshot(format);
  const parcel = selection ? simulation.inspect(selection.x, selection.y) : null;
  report('frame', { ...state, parcel });
}

function pause() {
  if (mode !== 'paused') completedRate = measuredRate();
  clearTimeout(timer);
  mode = 'paused';
}

function pump() {
  if (mode === 'paused') return;
  const sliceStarted = performance.now();
  const fast = mode === 'fast';
  let steps = 0;
  while (steps < 100 && performance.now() - sliceStarted < 32) {
    if (fast ? tick >= target : performance.now() < nextTickAt) break;
    tick = simulation.step();
    nextTickAt += 1000 / speed;
    steps++;
  }

  if (fast && tick >= target) {
    pause();
    frame();
    return;
  }

  const now = performance.now();
  if (fast && now - lastReport >= 350) {
    lastReport = now;
    report('progress', simulation.summary());
  } else if (!fast && steps && now - lastReport >= 95) {
    frame();
  }

  const ms = fast ? 0 : Math.max(0, nextTickAt - performance.now());
  timer = setTimeout(pump, ms);
}

self.onmessage = ({ data }) => {
  if (data.type === 'reset') {
    pause();
    runId = data.runId;
    selection = null;
    format = data.format;
    tick = 0;
    target = 0;
    startedAt = 0;
    completedRate = 0;
    simulation = createSimulation(data.seed, data.settings, data.experiment);
    frame();
    return;
  }
  if (!simulation || data.runId !== runId) return;

  switch (data.type) {
    case 'play':
    case 'fast': {
      pause();
      mode = data.type === 'fast' ? 'fast' : 'playing';
      speed = data.speed ?? speed;
      target = mode === 'fast' ? tick + data.steps : 0;
      startedAt = performance.now();
      startedTick = tick;
      nextTickAt = startedAt;
      lastReport = startedAt - 95;
      timer = setTimeout(pump, 0);
      break;
    }
    case 'speed':
      speed = data.speed;
      if (mode === 'playing') {
        nextTickAt = performance.now();
        clearTimeout(timer);
        timer = setTimeout(pump, 0);
      }
      break;
    case 'pause':
      pause();
      frame();
      break;
    case 'step':
      pause();
      startedAt = 0;
      completedRate = 0;
      tick = simulation.step();
      frame();
      break;
    case 'format':
      format = data.format;
      if (mode !== 'fast') frame();
      break;
    case 'inspect':
      selection = data.point;
      postMessage({ type: 'parcel', runId, state: selection ? simulation.inspect(selection.x, selection.y) : null });
      break;
  }
};
