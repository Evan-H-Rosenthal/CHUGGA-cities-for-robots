# TASK-011 — Rework the traffic signal cantilever

**Status: In review** — 2026-12-30 owner approval “You have the go-ahead to implement Task 011.”

A driver should recognize a traffic light from down the road. A robot looking across a crossing should see a clear hand or walking person. Improve the existing pole, overhead arm and lights as one matching set. Show the owner how they look on a short and a long arm before replacing any library assets.

**Next action:** Auditor checks the [staged candidate](../reports/TASK-011.md) based on 182aeac1d87ff48b3672634e8b4ba6724bf9f749. Owner decides publication.

**Sol recommended — GPT-6.2 Sol Medium.** One Developer run. Visual proportions and the way the brackets fit an adjustable arm benefit from judgment. Use the existing Blender tools and stop at the comparison sheet.

## What to build

Start from the [TASK-008 signal models and controls](../reports/TASK-008.md). Reuse the geometry and palette that already work. Inspect the existing files before choosing details. Prioritize a convincing silhouette, hardware that visibly connects and signals that read clearly at street level. Use [NYC signal poles](https://www.nycstreetdesign.info/node/599) for visual reference. Keep the simplified style of the surrounding furniture.

| Staged file | Design and fit in meters |
| --- | --- |
| TrafficPost.glb | Tapered metal upright, simple anchored foot, believable arm joint and end cap. Base diameter 0.30, origin at grade, arm along local +X with underside at 6.13. Keep adjustable reach. |
| VehicleSignal.glb | Red, amber and green lenses from top to bottom, individual shades and dark inactive lenses. Keep the mounting stem, bottom at 4.87 when assembled and overall height 1.26. Fit within 0.448 × 0.332 m in plan. |
| CrosswalkSignal.glb | Dark housing with a shallow visor, a recognizable white walker or orange hand and a rear bracket that meets the pole. Preserve independent state switching. Fit within 0.666 × 0.435 × 0.666 m. |

Use Blender Z up. Each display faces local +Y and rotates independently of its support. Follow [TASK-010 dimensions](../../src/engine/roads/signal-dimensions.js). Place the pedestrian housing bottoms at 2.20, 2.98 and 3.76 m above grade when sharing a post. The 0.55 m projection measures from pole axis to outer edge. Apply the existing 0.115 m rear offset once. Keep vehicle and pedestrian lamps independently switchable in Blender. A GLB may show one static state.

## One practical demonstration

Use the packed controls.py in the existing Furniture.blend as the starting point. Work on a copy in Workspace/TASK-011/ with a fresh run folder. Use the installed Blender in background mode. Keep the scripts and staged files together. No custom renderer or city regeneration.

In one self-contained Signals.blend, show a short arm (2.45 m, head at 1.975 m) and a long arm (9.10 m, heads at 2.05, 5.43 and 8.55 m). Measure offsets from the pole axis. On one upright place three pedestrian faces aiming along +X, +Y and halfway between. These two examples exercise the actual hardware without depending on city placement. Keep the existing configure and state controls usable after reopening.

Run the builder with the following command after setting $blender to the installed executable and $run to the fresh working directory containing build.py.

~~~powershell
& $blender --background --factory-startup --python-exit-code 1 --python "$run/build.py"
~~~

## Done when

- Reimport each staged GLB alone and reopen Signals.blend. Verify dimensions within 5 mm, socket contact, no floating or overlapping housings and correct facing. Change the long arm to the short example and back. Check the pole stays fixed, the old heads disappear and the replacements align. Check 12 m reach once without rendering.
- Produce one compact comparison sheet. Include the previous and revised assembly from the same angle, the vehicle faces from the approach and both pedestrian states from the same opposite-curb position at 0.64 m eye height. Use the existing preview setup. Allow one targeted correction for an obvious defect, then stop for feedback.
- Developer records the revision, source and output hashes, exact command, elapsed time, measurements and sheet location in the report. Auditor checks the staged files and views. Owner judges appearance and decides publication.

Leave the originals and shared lineup untouched pending publication approval. Defer the separate pedestrian-only pole, city import, junction collision repairs, Gazebo, controller logic, camera tuning and final file format. Escalate a mounting mismatch with the measured difference. No additional design passes.


