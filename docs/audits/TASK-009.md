# TASK-009 — Independent placement review

Drivers no longer had duplicate lane assignments in the saved plans. Some corners still lack a display. A pink dot can also mean a missing vehicle arm even when every walk light is present. Keep this option under review. The owner decides whether to approve the [proposed follow-up](../tasks/TASK-009.md#proposed-follow-up).

Reviewed 853d6c0 through ec8bc815ad4b6927817632e9d27ae01104072214 at local HEAD 3218bb413b17acd1e093c671a36d5d1b1aa717e1. Later commits changed documentation only. [Developer evidence](../reports/TASK-009.md) includes saved layouts from the earlier placement pass with anomaly annotation checked separately.

## Independent checks

Ran node --test test/signal-plan.test.js (11 passed). In Node read the seven *-plan.json files under Workspace/TASK-009/completion. Subtracted assigned vehicle lane IDs and pedestrian crossing/end keys from recorded demand and compared list lengths with unique counts. Zero repeated assignments. Five provisional cases lacked 226 vehicle and 25 pedestrian heads. Two furniture cases lacked 74 and 196 respectively. The latter comprise 180 no-safe-landing records and four ambiguous crossings with 16 ends. No extra inspection reasons in these files. Counts depend on the recorded demand. No fresh city generation, full suite, build or browser run in this review.

## Findings

- **High, confirmed coverage limitation.** In [planning](../../src/engine/roads/signal-plan.js) the scramble branch skips every end. The [crossing builder](../../src/engine/pedestrian/links.js) already orders four curbs around the junction. Four missing ends currently count once each. Two directions at each corner require eight targets per scramble. Keep the two measures separate.
- **Medium, confirmed search limitation.** The vehicle score rewards proximity before checking actual mount compatibility. Existing posts can share two heads, but dedicated posts commit to the first passing site, then try to share. A slightly farther corner can lose to a single-use site. The [curb sampler](../../src/engine/furnishings/furniture.js) offsets from individual edges. Its finer steps cannot guarantee a usable corner. A missing landing alone cannot establish that a robot bypass failed.
- **Medium, confirmed presentation ambiguity.** The [overlay](../../src/viewer/IntersectionTrafficOverlay.jsx) draws every diagnostic at its recorded position. A missing far-side assembly uses the junction center. Several approaches can overlap there. A missing landing uses the curb. A scramble uses the crossing center. Installed posts can also be flagged. Counts of visible lights alone cannot establish correct assignments. The two final runs still need review of robot area loss and the extra component in the larger case.
- **Unverified owner observations.** Seed 42, junctions 81, 13, 169, 135, 10 and 68 and shoreline sites. No matching saved signal export located. Reproduce using the owner's stage and settings. Trace each marker to a specific demand before classifying a false positive. No evidence yet that all coastal flags have the same cause.
