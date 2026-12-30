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
