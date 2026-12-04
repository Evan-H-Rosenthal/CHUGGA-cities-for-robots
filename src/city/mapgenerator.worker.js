let engine;

self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'initialize') {
      // Keep this a runtime import so the LGPL module can be independently replaced.
      engine = await import(/* @vite-ignore */ data.url);
      postMessage({ type: 'ready', groups: engine.parameterGroups, defaults: engine.defaults });
    } else if (data.type === 'generate') {
      const city = await engine.generateMap(data.seed, data.settings);
      postMessage({ type: 'city', city });
    }
  } catch (error) {
    postMessage({ type: 'error', message: error.message });
  }
};
