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
