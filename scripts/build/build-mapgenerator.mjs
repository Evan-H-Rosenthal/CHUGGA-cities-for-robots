import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, realpath, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildEngine } from '../../vendor/mapgenerator/build.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const vendor = join(root, 'vendor', 'mapgenerator');
const output = join(root, 'public', 'vendor', 'mapgenerator');
await mkdir(output, { recursive: true });
await buildEngine(join(output, 'engine.mjs'));

const notices = ['COPYING', 'COPYING.LESSER', 'NOTICE.md', 'notices'];
for (const file of notices) await cp(join(vendor, file), join(output, file), { recursive: true });

const stage = await mkdtemp(join(tmpdir(), 'mapgenerator-source-'));
try {
  const source = join(stage, 'mapgenerator-source');
  for (const file of [...notices, 'src', 'build.mjs', 'package.json']) {
    await cp(join(vendor, file), join(source, file), { recursive: true });
  }
  const { dependencies } = JSON.parse(await readFile(join(vendor, 'package.json'), 'utf8'));
  // Include the published source distributions used in this engine bundle.
  for (const name of Object.keys(dependencies)) {
    const installed = join(root, 'node_modules', name);
    await cp(installed, join(source, 'node_modules', name), { recursive: true });
    for (const file of (await readdir(installed, { withFileTypes: true }))
      .filter(entry => entry.isFile() && /^(license|copying|notice)/i.test(entry.name))) {
      const notice = name + '-' + file.name;
      await cp(join(installed, file.name), join(output, 'notices', notice));
      await cp(join(installed, file.name), join(source, 'notices', notice));
    }
  }
  const tar = process.platform === 'win32' ? join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar';
  execFileSync(tar, ['-czf', join(output, 'source.tar.gz'), '-C', stage, 'mapgenerator-source']);
} finally {
  const resolved = await realpath(stage);
  if (dirname(resolved) === await realpath(tmpdir()) && basename(resolved).startsWith('mapgenerator-source-')) {
    await rm(resolved, { recursive: true, force: true });
  }
}
