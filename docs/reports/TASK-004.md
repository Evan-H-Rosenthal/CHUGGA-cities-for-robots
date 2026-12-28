# TASK-004 - Local generation experiments

A developer can now check one rule or inspect a block without waiting for a city rebuild. Each small case changes one measurement and shows a failure and a pass. The saved neighborhood matched 37 source results in under a second per run. The Auditor independently repeats the checks next. The owner decides [acceptance](../tasks/TASK-004.md).

Local candidate `a2d36c965db5225251fb91226e5b1f377f089b4a` follows `8d7bdc3f0da248d1f7e3e0eabb6f2848cbab5424`. The [guide](../TASK-004.md) explains the source, boundaries and results. See the [stage map](../architecture.md#local-generation-checks) for the four commands.

## Timing

Windows x64, Node 22.14.0, same workstation and lock. Times in seconds, three sequential runs per row. Each trial started a fresh Node process with dependencies already installed. Filesystem caches were left warm between runs. Replays read fixed geometry and recomputed the answers in each process. Timers include process startup, reading inputs and writing results through process exit. No concurrent timing runs.

| Workflow | First | Second | Third | Median |
| --- | ---: | ---: | ---: | ---: |
| Original road test | 0.2245 | 0.2231 | 0.2129 | 0.2231 |
| Original street furniture test | 0.3803 | 0.3935 | 0.4039 | 0.3935 |
| Original clearance test | 0.3852 | 0.4018 | 0.4267 | 0.4018 |
| Source city through clearance | 23.1022 | 23.3672 | 22.8953 | 23.1022 |
| Replay `road` | 0.1513 | 0.1455 | 0.1493 | 0.1493 |
| Replay `bench` | 0.1417 | 0.1395 | 0.1370 | 0.1395 |
| Replay `opening` | 0.1460 | 0.1691 | 0.1616 | 0.1616 |
| Replay `neighborhood` | 0.5144 | 0.4816 | 0.4949 | 0.4949 |

The starting measurements preceded fixture extraction. Ran `node --test --test-name-pattern=<pattern> <file>` with `asymmetric lane edge` in [corridor tests](../../test/corridor-conflicts.test.js) and `metric furniture groups`, then `clearance splits` in [pedestrian tests](../../test/pedestrian-semantics.test.js). Each selected one passing test. These measure the prior workflow. The new pairs use simpler inputs and write geometry, so the focused times describe different amounts of work.

For the neighborhood, the starting workflow ran the full seed 42 source through clearance each time, including serialization. Used the [TASK-003 generation calls](TASK-003.md#menu-cases) with 350 by 350 m, default corridors and roomier blocks. `node Exports/task004-1798422888773/start.mjs source1` through `source3` saved complete city JSON and checksums. All three gave the same full clearance fingerprint as TASK-003. Local timing records are in `Exports/task004-1798422888773/` under starting.jsonl, city-times.txt and revision-times.json. The replay rows use `node scripts/task004/replay.mjs <name>`. Compared SHA-256 for diagnostics and, where applicable, the map. Every repeat agreed. The three focused cases met the 10 s median limit. The block met the 30 s limit. Full generation took about 47 times as long as checking the saved neighborhood on this seed. See the local example `Exports/TASK-004-neighborhood-CE4ZLV/map.svg`.

## Source comparison and handoff

Once per fixture, [building the engine and capturing the city](../TASK-004.md#check-the-origin-once) took 0.155 s and 26.008 s respectively in a separate verification run. The initial extraction took 27.027 s with the existing engine. Both captures matched the [stored inputs and full-city results](../../test/fixtures/TASK-004/block.json) after JSON parsing. The source hash also matched the three timed cities. The local detector reproduced four overlaps and fourteen clearance findings using the surrounding road geometry. Access status and minimum widths agreed exactly for 15 crossings and four direct park entrances. Entrance 14 stayed disconnected. Wider robot coverage in the tests checks that local geometry drives the calculations.

`node --test test/task004-replay.test.js` passed 4 tests. `npm.cmd test` passed all 154. `npm.cmd run build` passed with the large chunk advisory. Chrome rendered the saved SVG with the dashed boundary and numbered entrances. No production pipeline or pin changed, so a new five-city replay was skipped. `node scripts/check-baseline.mjs docs/baseline-v1.json Exports/baselines/task002-3aa23cc` verified the existing five cases and all 30 snapshots. Git still lists all 40 tracked TASK-002 files. `git check-ignore Exports/baselines/trial/42/manifest.json` verified the local rule.

Auditor reruns the four commands in sequence three times, compares the local measures with the source and checks that new output stays untracked. The existing road findings and the cause of the failed entrance remain open.
