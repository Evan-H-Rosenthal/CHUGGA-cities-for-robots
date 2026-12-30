# TASK-009 B2b review

More lights share a pole, but the city still needs the same number of poles and the same people are missing lights. One replay ran slower. Recommend a bounded performance check before adding vehicle alternatives. Owner decides next scope.

Reviewed d36db72 to 7ba2c388b46b396707ff9ebde1961341dd5afb16 at a9bdc64f780236b599da059b648a58ae87b566ee. See [handoff and replay](../reports/TASK-009.md). Local evidence under Workspace/TASK-009/B2b-20261230-snapshot-{prior,checked}. Seed 42 final saved city, 1000 by 750 m. Reran node --test test/signal-plan.test.js (23 passed). No fresh full city, build or browser run.

Read each candidate.json, flatten posts by crossingId and endIndex and compare pole coordinates. 1958 distinct ends both ways, 44 moved, 2076 supports and 70 failed landings each. Two-display posts rose 30 to 51 while vehicle supports with displays fell 978 to 957. No recovery at the eight named sites. The [planner](../../src/engine/roads/pedestrian-signal-layout.js) rewards sharing on ties and stops at the first pair site retaining baseline service, even when another site could recover a missing end.

Medium performance concern. Saved furniture times 166.44 versus 182.62 seconds. Instrumented run 170.69 seconds. Runs include unrelated furniture work. Repeated group scans over all posts and lane rays and repeated finish calls warrant isolated timing. Insufficient evidence of a consistent whole-city slowdown.

Medium search concern. Reproduce with a synthetic pair whose first safe shared position preserves coverage but blocks the third end and whose next position serves all three. Add that test before extending search. Keep vehicle positions fixed. Verify results on local inputs before any full generation. Existing final clearance verification remains deferred.
