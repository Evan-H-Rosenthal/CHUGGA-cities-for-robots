
import { defineConfig } from 'vite';

export default defineConfig({
  optimizeDeps: {
    // Prepare worker-only dependencies at startup so opening the map does not reload the app.
    include: ['jsts', 'polygon-clipping'],
  },
});
