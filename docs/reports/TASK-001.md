# TASK-001 — Shared checkpoint selection

Local candidate `946508711f3fd836b2a5355e799e501dd1d05651` from `c24623c9a0cee8c446709b75b34777982e7bb994`. [Task](../tasks/TASK-001.md) · [Architecture](../architecture.md)

The [registry](../../src/engine/pipeline/checkpoints.js) supplies menu metadata, initial selection and feature inheritance to React and the pinned runner. The [fixture](../../test/checkpoints.test.js) captures the original entry's ordered menu and enabled flags independently. The linearGeneration flag chooses the component. Park lab navigation stays in React.

The [worker](../../src/city/linear-generation.worker.js) and [runner](../../scripts/pin-baseline.mjs) still translate options separately. Staged streets always use metric widths. The early metricStreets prop applies only to the single-generation component. The worker supplies a live parcel refinement callback. The manifest records its availability. Future option changes need both mappings checked.

## Verification

- `node --test test/checkpoints.test.js` passed 14 checks. `npm.cmd test` passed all 140. `npm.cmd run build` passed with a chunk size warning.
- Headless Chrome on Vite preview opened the park lab and returned, loaded the metric experiment with Regenerate enabled, and completed terrain and street preview at seed 42 for surface and corridors. Changing the seed to 43 and 57 respectively marked both stages out of date. The early experiment runs as one generation. Browser coverage used its own controls.
- Node 22.14.0, Windows, default corridor settings, 1000 × 750 m. Followed [replay](../baseline.md) in pin order with one process per seed and run name `task001-9465087-1798343239560`. Focused tests passed so the trial was skipped. Local evidence is in `Exports/baselines/task001-9465087-1798343239560`. Browser profiles under Exports are separate from replay inputs.

```powershell
node scripts/check-baseline.mjs docs/baseline-v1.json Exports/baselines/task001-9465087-1798343239560
```

All five inputs and 30 outputs matched, including both full access snapshots with the recorded validation flags and all provisional exports. The checker reported the new candidate revision and runner hash `fb3de9d7704aa8d8a537ea27c21f53400d77268bfa6e479a240f674840f17058` from the shared import and option mapping. The engine matched. The first full case reproduced the short graph segment log.

Auditor should compare the fixture to the parent entry, inspect the mappings and rerun the command above on the saved output. Owner acceptance remains open.
