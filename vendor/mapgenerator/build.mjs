import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const root = fileURLToPath(new URL('.', import.meta.url));
export function buildEngine(outfile) {
  return build({
    absWorkingDir: root,
    entryPoints: ['src/headless.ts'],
    outfile: resolve(outfile),
    platform: 'browser',
    format: 'esm',
    bundle: true,
    mainFields: ['browser', 'main', 'module'],
    legalComments: 'eof',
    banner: { js: '/* MapGenerator by ProbableTrain and contributors. LGPL-3.0-only. See NOTICE.md, COPYING.LESSER, COPYING and source.tar.gz. */' },
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await buildEngine(process.argv[2] ?? resolve(root, 'engine.mjs'));
}
