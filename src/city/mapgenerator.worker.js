let engine;
let pending;
let generating = false;

async function generate(data) {
  pending = data;
  if (generating) return;
  generating = true;
  while (pending) {
    const { seed, settings, requestId } = pending;
    pending = null;
    try {
      const city = await engine.generateMap(seed, settings);
      postMessage({ type: 'city', city, requestId });
    } catch (error) {
      postMessage({ type: 'error', message: error.message, requestId });
    }
  }
  generating = false;
}

self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'initialize') {
      // Keep this a runtime import so the LGPL module can be independently replaced.
      engine = await import(/* @vite-ignore */ data.url);
      postMessage({ type: 'ready', groups: engine.parameterGroups, defaults: engine.defaults });
    } else if (data.type === 'generate') {
      await generate(data);
    }
  } catch (error) {
    postMessage({ type: 'error', message: error.message });
  }
};
