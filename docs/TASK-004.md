# TASK-004 local experiments

Run one check while changing a road, a street fixture or a robot access rule. A focused command runs the bad input and its working counterpart together. The neighborhood checks the same streets and destinations after each edit. The [owner decides acceptance](tasks/TASK-004.md) following independent review.

## Run a case

Use Node 22.14.0 at the project root. Install the locked dependencies once with `npm ci` on a new checkout. Each command below works from the committed inputs.

| Command | Only change, in meters | Expected result |
| --- | --- | --- |
| `node scripts/replay/local-cases/replay.mjs road` | Move parallel centerlines from 5 to 12 m apart | The 20-square-meter pavement overlap disappears and the detector reports zero findings. |
| `node scripts/replay/local-cases/replay.mjs bench` | Deepen the sidewalk from 1.8 to 2.6 m | Seed `2` places nothing on the narrow strip and one bench on the wider one. Both the seat and the 1.5 m walking strip beside it fit. |
| `node scripts/replay/local-cases/replay.mjs opening` | Widen a doorway from 1 to 1.5 m | A pedestrian can pass in both cases. The robot's two separate usable regions join and it can pass. |
| `node scripts/replay/local-cases/replay.mjs neighborhood` | Hold the source geometry fixed | Four overlap patches, 14 roadside clearance findings, all 15 crossings accessible and park entrance 14 disconnected. Entrances 15 through 17 pass. |

`FAIL` is the expected first result in each pair. A zero exit code means the pair flipped as expected or the neighborhood matched the source. Each invocation prints its new folder in `Workspace/`. Open `diagnostics.json` for polygon coordinates, conflict reports, furniture positions or access measurements. The neighborhood also writes `map.svg`. Hover over orange markers for the road IDs. The red marker at entrance 14 has enough measured width but fails the connection check. This records an existing finding, whose root cause is open.

[Case inputs and origins](../test/fixtures/local-replay/focused.json) adapt the [corridor](../test/corridor-conflicts.test.js) and [sidewalk tests](../test/pedestrian-semantics.test.js). Each pair fixes the seed and all remaining dimensions. Two 20 m streets are each 6 m wide. The bench uses an 8 m curb. The opening joins two rooms across a 2 m passage. The [robot](../src/engine/pedestrian/robot.js) needs about 1.185 m, the diagonal of its 0.569 by 0.678 m body plus 0.15 m per side. Run `node --test test/task004-replay.test.js` for the detailed assertions.

## What the neighborhood preserves

The [saved block](../test/fixtures/local-replay/block.json) comes from seed `42` at Road Corridor Conflicts in a 350 by 350 m world. The source section records the Git revision, effective settings and the SHA-256 fingerprint of the full clearance result. Coordinates are in meters, x right and y down. The dashed rectangle covers x 100 to 185 and y 135 to 245. A 12 m strip of surrounding geometry extends the working window to x 88 to 197 and y 123 to 257.

The [capture script](../scripts/replay/local-cases/capture.mjs) takes inputs from the existing stages, following the [plaza replay](activity-plaza-evaluation.md) practice of retaining nearby obstacles. [Replay](../scripts/replay/local-cases/neighborhood.mjs) calls both production checks again. Street tracing, land subdivision, planting and furniture placement have already happened. The dedicated bench example reruns placement. Use a full city to study placement order, global lane routing or a route that leaves this area and comes back.

- **Roads.** Keep complete ordered centerlines and pavement for profiles touching the working window, including their original signed widths. Preserve junction legs, distances along each road and merged junction shapes when all participants are present. Remap road indices in source order. The overlap detector uses those junctions and two-leg bends to exempt legitimate shared pavement. Only count patches whose interior marker lies in the dashed rectangle. A patch can extend beyond it. A road finding is a review flag.
- **Walking surfaces.** Intersect the original pedestrian, park path and furnished traversable polygons with the outer window, preserving holes. The traversable input already excludes occupied space. Keep full park centerlines intersecting the window for display. The SVG viewport clips lines visually. The cut creates no new park entrance, street junction or terminal.
- **Robot access.** Keep original crossing test points and direct park approaches in the interior. Recompute the area where the robot center fits. Compare each original ID, pedestrian connection, robot access and minimum width with the source. Component numbers depend on the extent of the map and stay local. Routes outside the window may reconnect elsewhere. The source comparison establishes agreement only for the stored probes, robot and window.

## Check the origin once

The small examples require no engine build or city capture. To audit the source on the recorded generation code, use a clean checkout with dependencies installed and the two commands below. The first builds the map engine. The second makes a fresh city and writes a candidate in a new local run folder.

```powershell
node vendor/mapgenerator/build.mjs public/vendor/mapgenerator/engine.mjs
node scripts/replay/local-cases/capture.mjs
```

Compare the new `block.json` with the checked-in file. The source revision records the checkout used. The source city fingerprint, surrounding inputs and interior results should agree for the same generation code and settings. Preserve any first difference for review. Capture reads route status and road findings from the complete city. The recorded expectations come from the whole city.

## Local evidence

[Git exclusions](../.gitignore) keep future untracked `Workspace/` runs local. Preserve the [TASK-002 evidence](reports/TASK-002.md) and all previously tracked files. Use fresh directories and stage named files only. A local case checks one neighborhood. Changes to production generation still require [baseline replay](baseline.md).
