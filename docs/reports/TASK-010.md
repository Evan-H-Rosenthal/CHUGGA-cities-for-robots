# TASK-010 — Complete intersection equipment

## Part 1 — Define signal demand

The planner can now describe which way each walking display must face before choosing a pole. Ordinary crossings need two faces and a four-corner scramble needs twelve. The new tests verify the direction mapping and identify missing or repeated assignments. Physical scramble placement remains for Part 3.

Code revision `047587c97c93b313ff1dc684273899dede58f727`. [Signal demand](../../src/engine/roads/signal-plan.js) preserves crossing order and IDs, labels ordinary, lateral and diagonal directions, and reports malformed inputs. A separate comparison uses junction and incoming lane IDs for vehicles and crossing, mounting end and destination end IDs for pedestrians. Duplicate assignments are reported separately from set coverage.

The existing planner still places ordinary heads using its previous record shape. Scramble placement and the new coverage counts remain disabled until the later parts. Malformed ordinary crossings now include a specific diagnostic detail.

The [focused tests](../../test/signal-plan.test.js) passed all 27 cases. The four demand tests include independently specified pairs, reversed winding, separate divided segments, malformed rings and duplicate assignments. The production build passed with the existing large-chunk warning.

~~~powershell
node --test --test-name-pattern="pedestrian demand|malformed crossing demand|demand comparison" test/signal-plan.test.js
node --test test/signal-plan.test.js
npm run build
~~~

No city replay or pinned suite was run for this part. The combined verification remains in Part 5. Parts 2–5 are pending. The Developer continues with vehicle placement and reusable supports when directed.

## Part 2

Scheduled streetlights can carry walking displays at the reserved base with one ID and a protected bypass. Vehicle sites favor compatible displays. Local revision a4c5ac9 passed all 40 tests with node --test test/signal-plan.test.js test/road-refinement.test.js and npm run build with a chunk size warning. Fixtures cover sharing, blocked bypass, provisional placement and outgoing traffic. City and pinned checks remain for Part 5.

## Part 3

Each corner now gets one placement pass. Four scramble bases serve twelve directions in the fixture. A scheduled lamp retained all three destinations and its reserved ID. A blocked corner reports its three failed directions. The former visibility veto is advisory because a line on the map ignores display height. The former layout retry test now checks existing mast use in one pass.

Local code 9e586df. All 36 tests passed with node --test test/signal-plan.test.js. npm run build passed with the chunk size warning. The [saved junction 263 sample](../../Workspace/TASK-009/B2-20261230-handoff/junction-263.json) at (968.874, 158.740) passed the recorded physical checks and failed visibility. The fixture replays that candidate for 919/0 with a blocked ray. The eight saved handoff files contain 213 such samples across 14, 160, 169 and 263. These are reconstructed checks. Final city access and coverage await Part 5. Consumer migration belongs to Part 4.

## Part 4

Directional counts, individual selection and diagnostic targets now follow the crossing, mounting end and destination end. Signal plans use version 2 and the optional road export uses schema 3. Hosts include their furniture ID and kind. Local code e311b87 passed 52 focused signal and checkpoint tests and the production build. The tests serialize an eleven-direction scramble and retain the missing diagonal. Full-city and pinned checks remain in Part 5. The inspector and export have automated record coverage but have not been inspected in a running browser.

## Part 5 — Verification stopped at coverage mismatch

The historical generator matched its reference. The saved seed-42 city still has unserved lanes and walking directions with the new signal planner. The eight requested junctions have complete coverage, but other locations do not. The Auditor should examine the saved failures before more city runs. TASK-010 remains in progress.

The clean candidate was `88c31430250dc308cdecfb94a906449b0e49a778` on Windows with Node 22.14.0 and the checked-in lockfile. No generator code changed in Part 5.

| Check | Result |
| --- | --- |
| `npm test` | 309 passed, 5 failed in the archived TASK-009 reference copy, as previously documented. [Log](../../Workspace/TASK-010/part5-20261226/npm-test.log) |
| Active tests | 211 passed. [Log](../../Workspace/TASK-010/part5-20261226/active-tests.log) |
| `npm run build` | Passed with the existing large-chunk warning. [Log](../../Workspace/TASK-010/part5-20261226/build.log) |
| Historical baseline | Five input sets and all 30 output hashes matched. [Log](../../Workspace/TASK-010/part5-20261226/baseline.log) and [manifests](../../Workspace/baselines/task010-part5-20261226/) |
| Saved seed 42 | 1,000 × 750 m, final Clearance, stored robot and settings. [Independent counts](../../Workspace/TASK-010/part5-20261226/seed42-audit.json) and [annotated sheet](../../Workspace/TASK-010/part5-20261226/signal-sheet.svg) |

The saved city has 2,076 posts versus 1,807 after replanning. Both have 1,472 of 1,491 incoming lanes assigned. The first missing lane is `10:10.3-in1` at (144.256, 376.731) m. Approach `10.3` also misses `10.3-in2`. Its search rejected 3,588 candidates as outside the far-side range. This search does not prove that no legal site exists.

Independent directional counting found 1,958 of 2,076 walking directions in the saved plan and 2,048 in the new plan. Of the 28 currently missing, 26 were served in the saved plan. The first is `36:1:0` at curb (927.959, 394.648) m, near junction 307. Its recorded failure is `ground-or-bypass`. Across the city, 27 failures have that reason and one has `different-landing`. The saved ordinary heads were matched to their opposite end for comparison. Scrambles require three directions per end under the new convention.

No duplicate or unexpected assignments, merged heads, reversed faces, near-side placements or lateral alignment errors were found by the independent recount. The planner reported two vehicle sightline reviews. Crossing and directed-traffic geometry matched within 0.000001 m. Crossing, park entrance and building access status changes numbered zero. Robot-center area changed from 94,559.07 to 95,328.79 m² and connected regions from 79 to 81.

| Junction | Position in meters | New nearby crossing coverage |
| --- | --- | --- |
| 14 | 461.677, 239.535 | Complete |
| 85 | 362.020, 315.256 | Complete |
| 118 | 718.859, 234.344 | Complete |
| 123 | 788.893, 130.820 | Complete |
| 160 | 821.476, 166.273 | Complete |
| 169 | 488.566, 235.980 | Complete |
| 263 | 972.160, 165.206 | Complete |
| 264 | 972.636, 232.549 | Complete |

The sheet shows ordinary junction 14 and scramble 53 at junction 313. The scramble has twelve heads on four posts. Seed-42 stage times are recorded separately in the [replay log](../../Workspace/TASK-010/part5-20261226/seed42.log).

Run from the project root with a fresh output folder and run name. The saved input must remain unchanged.

```powershell
npm test
npm run build
$pin = Get-Content docs/baseline-v1.json -Raw | ConvertFrom-Json
foreach ($seed in $pin.cases.PSObject.Properties.Name) {
  node scripts/baseline/pin-baseline.mjs $seed task010-part5-20261226
  if ($LASTEXITCODE) { throw "Generation failed for $seed" }
}
node scripts/baseline/check-baseline.mjs docs/baseline-v1.json Workspace/baselines/task010-part5-20261226
node --max-old-space-size=8192 Workspace/TASK-010/part5-20261226/seed42.mjs
node Workspace/TASK-010/part5-20261226/seed42-audit.mjs
```

The [replay helper](../../Workspace/TASK-010/part5-20261226/seed42.mjs) uses the saved TASK-009 checkpoint and its stored settings. The [counting helper](../../Workspace/TASK-010/part5-20261226/seed42-audit.mjs) reads the resulting evidence. Bulk files remain local.

The optional five-seed replay was not launched after the first coverage mismatch. Its road, final access and physical conflict requirements remain unverified for those seeds. The Auditor should review the missing keys and physical failure reasons before further runs. The owner decides any change to placement rules or acceptance. No pins or defaults were changed.
