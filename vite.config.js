
import { defineConfig } from 'vite';
import { parkUpstreamsPlugin } from './scripts/build/park-lab/park-upstream-engines.mjs';
import { execFileSync } from 'node:child_process';

let revision = 'unavailable', sourceModified = null;
try {
  revision = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  sourceModified = !!execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
} catch { /* source archive without Git metadata */ }

export default defineConfig({
  plugins: [parkUpstreamsPlugin()],
  define: { __CHUGGA_REVISION__: JSON.stringify(revision), __CHUGGA_SOURCE_MODIFIED__: JSON.stringify(sourceModified) },
  optimizeDeps: {
    // Prepare worker-only dependencies at startup so opening the map does not reload the app.
    include: ['jsts', 'polygon-clipping'],
  },
});
