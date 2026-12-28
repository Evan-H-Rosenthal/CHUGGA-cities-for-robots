# TASK-005 - City file round trip

A reader can now load a street corner and check whether a delivery robot can reach a building. The saved file preserves the link from building 754 through its door to the sidewalk. It also retains a crossing people can use and the robot cannot. The Auditor checks the file independently, then the owner decides [acceptance and whether to resume feature work](../tasks/TASK-005.md).

Local candidate `ebe4349eeea49cd989c3e6495d6844bbff2e3632`, parent `f7a92a43c653a2885061cf7496c875862d391244`. See the [14-feature sample](../../test/fixtures/TASK-005/city.json), [reader guide and commands](../TASK-005.md), [decision](../decisions/ADR-002.md) and [Node checks](../../test/task005-city-file.test.js).

## Evidence

- Used [retained TASK-002 evidence](../../Exports/baselines/task002-3aa23cc/540810844/manifest.json). Seed `540810844`, default corridors, 1,000 by 750 m, 69 by 40 m window. [TASK-004](../TASK-004.md) has all 15 crossings accessible. This source has a walking connection at crossing 1113 with only 0.672 m minimum width. The configured robot needs 1.185 m including its safety buffer. The entrance has an outdoor delivery point in robot region 1. The one-way approach and candidate turn are provisional.
- Windows, Node 22.14.0. `node --test test/task005-city-file.test.js` passed 19 checks. The reader reloaded a fresh copy under `Exports/`. The landmark, hole, delivery point, distances and travel order matched independent values. Both read and write rejected malformed examples including unsupported versions, ambiguous IDs and broken links. Unknown descriptive fields survived and a missing building use stayed absent.
- Ran the [source comparison](../TASK-005.md#source-and-independent-reproduction). Both decompressed snapshot hashes verified and the projection matched the sample exactly as parsed. `npm.cmd test` passed all 173 tests. `npm.cmd run build` passed with Vite's large chunk advisory.
- `git diff HEAD^ HEAD --check` passed on the code candidate. Only docs, isolated Node scripts, tests and the small example changed. Generation, public exports and reference files have an empty diff. Skipped a fresh city replay on that basis. `node scripts/check-baseline.mjs docs/baseline-v1.json Exports/baselines/task002-3aa23cc` verified the five retained cases and 30 pinned outputs.

The Auditor should try the documented command, independently check directions, links and the blocked crossing, then corrupt a copy under Exports. No open implementation blockers. The causes of the source restriction and the safety of the proposed turn are outside this file-preservation check.
