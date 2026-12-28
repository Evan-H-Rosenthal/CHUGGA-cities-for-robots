import { createUrbanSimulation } from '../../experiments/urban/index.js';

let engine, runId, timer;
let tick = 0;
let running = false;
let speed = 6;
let fast = false;
let complete = false;

function draw() {
  postMessage({ runId, state: engine.snapshot(), running, complete });
}
function pause() {
  clearTimeout(timer);
  running = false;
}
function advance() {
  if (!engine.step?.()) complete = true;
  else if (++tick === limit) complete = true;
}
let limit = 0;

function pump() {
  if (!running) return;
  const start = performance.now();
  let count = 0;
  do {
    advance();
  } while (fast && !complete && ++count < 6 && performance.now() - start < 26);

  if (complete) pause();
  if (!fast || complete) draw();
  if (running) timer = setTimeout(pump, fast ? 0 : Math.max(0, 1000 / speed - (performance.now() - start)));
}

self.onmessage = ({ data }) => {
  try {
    if (data.type === 'reset') {
      pause();
      runId = data.runId;
      engine = createUrbanSimulation(data.id, data.seed, data.settings);
      tick = 0;
      const state = engine.snapshot();
      limit = state.status.limit ?? 0;
      complete = !limit;
      postMessage({ runId, state, running, complete });
      return;
    }
    if (data.runId !== runId || !engine) return;
    if (data.type === 'speed') { speed = data.speed; return; }
    if (data.type === 'pause') { pause(); draw(); return; }
    if (complete || running) return;
    if (data.type === 'step') { advance(); draw(); return; }
    if (data.type === 'play' || data.type === 'fast') {
      fast = data.type === 'fast';
      running = true;
      timer = setTimeout(pump, 0);
    }
  } catch (error) {
    pause();
    postMessage({ runId, error: error.message });
  }
};
