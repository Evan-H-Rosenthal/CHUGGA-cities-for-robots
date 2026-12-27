# TASK-002 - Shared generation settings

A street setting could previously reach the app and the reference program through different code. Both now translate the same choices in [one module](../../src/engine/pipeline/generation-settings.js). Custom checks and all five reference cities reproduced the earlier results. The Auditor checks the evidence next, then the owner decides whether to accept [TASK-002](../tasks/TASK-002.md).

Local candidate `3aa23cc4ac96d6e98c0fbdc3d2c581fdcea8688d` follows `a7ead164792fe45262f04388319644085ee273e5`. The [worker](../../src/city/linear-generation.worker.js) reads each incoming message at its stage. The [runner](../../scripts/pin-baseline.mjs) supplies fixed defaults and records the six argument sets for a full replay. Ground takes no new settings. The street manifest stores the refinement switch and the session supplies the live function.

The UI still adjusts spacing for roomier blocks and assembles messages. The runner selects its own defaults and seed order. Each caller supplies progress and invokes stages separately. The worker retains its optional park stage, reuse, invalidation and diagnostic records. [Architecture](../architecture.md)

## Checks

- `node --test test/generation-settings.test.js test/checkpoints.test.js` passed 18 checks. The [fixture](../../test/fixtures/TASK-002.json) uses the previous worker's expressions for linear, surface and corridors. A temporary Node harness also exercised the worker handler and runner generation calls with stand-in stage functions and custom data for those three versions. It skipped diagnostics and disk writes. All six argument sets matched per caller and version. Only default corridors went through full reference generation.
- `npm.cmd test` passed 144 tests in the detached checkout. Its build script expected a checkout-local node_modules directory. Retried `npm.cmd run build` in the main checkout at the same code revision with only the staged working agreement changed. It passed with a bundle size warning.
- Headless Chrome on Vite preview, default corridors, seed 42. Observed outgoing worker messages with a temporary postMessage listener. Terrain used 32 m minor spacing. Streets completed with 62% local parking and robot width 0.64 m, length 0.78 m. Changing minor spacing to 38 m left terrain complete, streets out of date and buildings pending. Rerunning streets sent 38 m with the custom parking and dimensions retained and completed. Browser coverage ended there.

## Replay

Used the [guide](../baseline.md) on a clean detached candidate under Exports/task002-verify with Node 22.14.0, Windows, 1000 x 750 m, default corridors. Ran `node scripts/pin-baseline.mjs <seed> task002-3aa23cc` sequentially in pin order. Compared inputs and hashes after each process. Skipped the optional trial. Saved the run locally in `Exports/baselines/task002-3aa23cc`. From the main checkout the Auditor can run

```powershell
node scripts/check-baseline.mjs docs/baseline-v1.json Exports/baselines/task002-3aa23cc
```

The checker matched five input sets and all 30 decompressed snapshots, including two access records with the existing flags. The short segment message on the first full run also recurred. The runner hash changed because it imports the shared mapping and consumes the recorded arguments. The revision identifies the candidate above.

The engine bundle hash changed because the detached checkout resolved dependencies two directories higher. Compared with the original first run, 14 lines differed in relative module paths. In memory, replacing `../../../../node_modules/` with `../../node_modules/` reproduced the pinned engine SHA-256 for every saved engine. Original bundles are available for inspection. The reference stayed fixed.
