# TASK-003 - Generation stages

When a bench blocks a door, a developer can now inspect the entrance choice, the walking surface and the furniture placement separately. All 13 menu versions reproduced their earlier results on the small map. The five reference cities also matched through their recorded stages. The Auditor checks the handoff next. The owner decides whether to accept [TASK-003](../tasks/TASK-003.md).

Local code `5daaa43d2fce1bd2eb42e883b96e5018b9817ea9` follows `3a71c16787798c8f4f6c9fb459e8e63bcfd444b4`. See the [stage map](../architecture.md#generation-checkpoints) for dependencies, the optional park step and tests. Buildings starts with a copy of the street warnings. Ground owns parking edits and the cached preview description. Furniture copies surfaces and retains the original order of random choices. [Stage signatures](../../src/engine/pipeline/stage-signatures.js) now expose the UI's existing rules for testing.

## Menu cases

Node 22.14.0 on Windows, seed `42`, 350 by 350 m (minimum supported dimensions). Used UI defaults, including roomier blocks for metric and staged runs and the selected version's features. The first three cases used generateMap and derivePedestrianGeometry. The other ten used createMapCheckpoints and createPedestrianStages with the worker argument helpers. Every case finished buildPedestrianSemantics. This exercise used the generator entry points directly. Chrome coverage is below.

Local files in `Exports/task003-1798419091244/` include the temporary cases.mjs and its before.jsonl and final.jsonl. Ran `node Exports/task003-1798419091244/cases.mjs before` at the parent before editing the generator and the same command with `final` on the candidate. Use a fresh suffix for reruns because the script appends. Compared the two files byte for byte. All 13 complete clearance results and all 30 staged street, building and ground previews matched by SHA-256, a fingerprint of the serialized output.

Counts below match both runs. Roads count source lines. Footprints count native building shapes before fitting. Entrance records count final buildings assessed for access. Flags identify existing validation categories with findings, which the extraction preserves.

| Menu checkpoint | Roads | Footprints | Entrance records | Existing flags |
| --- | ---: | ---: | ---: | --- |
| `mapgenerator` | 50 | 542 | 424 | insufficient clearance crossings, disconnected park entrances |
| `mapgenerator-metric` | 26 | 580 | 463 | insufficient clearance crossings, disconnected park entrances, insufficient clearance park entrances, robot inaccessible park path components |
| `mapgenerator-expanded` | 26 | 580 | 447 | insufficient clearance crossings, disconnected park entrances, insufficient clearance park entrances |
| `mapgenerator-linear` | 26 | 580 | 447 | insufficient clearance crossings, disconnected park entrances, insufficient clearance park entrances |
| `mapgenerator-designed-plazas-checkpoint` | 40 | 452 | 340 | insufficient clearance crossings, disconnected park entrances, insufficient clearance park entrances |
| `mapgenerator-designed-plazas` | 29 | 487 | 351 | insufficient clearance crossings, disconnected park entrances, insufficient clearance park entrances |
| `mapgenerator-upstream-civic` | 28 | 408 | 242 | insufficient clearance crossings, disconnected park entrances |
| `mapgenerator-architectural-plazas` | 28 | 408 | 242 | insufficient clearance crossings, disconnected park entrances |
| `mapgenerator-activity-plazas` | 28 | 408 | 242 | insufficient clearance crossings, disconnected park entrances |
| `mapgenerator-mini-parks` | 28 | 408 | 242 | insufficient clearance crossings, disconnected park entrances |
| `mapgenerator-road-refinement` | 28 | 344 | 217 | disconnected park entrances |
| `mapgenerator-surface` | 28 | 344 | 217 | disconnected park entrances |
| `mapgenerator-corridors` | 28 | 344 | 217 | disconnected park entrances |

## Tests and browser

- `node --test --test-name-pattern 'street spacing rerun|replacing footprints|ground replays|furniture progress|first invalidate|minor spacing|semantic checkpoints|new street stage' test/stage-signatures.test.js test/pedestrian-semantics.test.js test/large-park-architecture.test.js` passed eight focused checks. These include retained terrain versus fresh generation after a spacing change, replacing footprints, repeating ground and furniture, and rechecking clearance on a retained model.
- `npm.cmd test` passed all 150. `npm.cmd run build` passed with the bundle-size advisory.
- Headless Chrome on the Vite production preview opened the park lab map and returned. At Linear Generation Steps, seed 42 and 350 by 350 m, all six previews completed. Changing robot width to 0.64 m marked clearance alone out of date. Reran clearance and changed minor separation to 38 m. Terrain stayed complete, steps 2 through 6 went out of date, and rerunning streets left 3 through 6 pending. See preview1.png through preview6.png, robot.png and spacing.png in the local case folder. Browser smoke coverage used this staged version. The other menu versions ran in Node.

## Pinned replay

Followed the [replay guide](../baseline.md) at the clean code revision above, default corridors, 1000 by 750 m. Used `node scripts/pin-baseline.mjs <seed> task003-5daaa43-1798419725527` in pin order with a fresh process per seed. Compared every manifest's inputs and hashes immediately. The menu runs served as focused cases. Skipped a separate road trial.

```powershell
node scripts/check-baseline.mjs docs/baseline-v1.json Exports/baselines/task003-5daaa43-1798419725527
```

All five input sets and 30 snapshots matched, including both access records with the recorded flags. Seed 540810844 repeated the known warning about a segment with fewer than two nodes. The engine matched the pin. The candidate revision and runner hash differ from the pin. The runner matches [TASK-002](TASK-002.md), which introduced shared settings. Replay files stay local under the path above.

Auditor checks the named dependencies against the parent, repeats the focused checks and verifies saved evidence. Owner acceptance and the priority of [TASK-004](../tasks/TASK-004.md) and [TASK-005](../tasks/TASK-005.md) remain open.
