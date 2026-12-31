# TASK-011 — Rework the traffic signal cantilever

**Status: Approved and Implemented** — [First candidate](../reports/TASK-011.md) returned for design revision. Original approval 2026-12-30 applies to the original work. Owner approved 2026-12-30 “Task 11 has been revised. Please re-read it and perform a new implementation.”

At a scramble, stand at one corner and look across the intersection. The three walking lights on the opposite corner should sit side by side at one height. Each neighbor sees the light aimed at their crossing. Two horizontal rails hold each box away from the pole. The owner judges the revised cluster before publication.

**Next action:** [Revised candidate](../reports/TASK-011.md#side-mount-demonstration) staged locally from 9c2ab08. Auditor checks the new assembly and owner decides publication.

**Sol recommended** — GPT-6.2 Sol Medium, one targeted Blender run. The challenge is fitting three faces and their brackets around one shaft without intersections. Keep the existing cantilever and vehicle models unchanged.

## Revised pedestrian mount — controlling requirements

Use the two owner photos in the Auditor thread. Photo one shows the bracket detail. Photo two shows the three-face layout. The following description is sufficient if the images are unavailable in the Developer thread.

- Make a pair of visible horizontal bars per head, one above and one below the box. Both run parallel from bands on the pole to short elbows connecting to the top and bottom of the housing. Show open air behind the housing. Remove the direct rear stub. Share upper and lower collars between brackets. Match the yellow hardware, dark face and existing symbols. Omit the countdown and street signs.
- Use one common housing bottom at 2.20 m above grade. Align tops, bottoms and optical centers within 5 mm across all three. Keep the upper and lower rails level across the set and the lower rail clear of the walking route. No vertical staggering, even as a fallback.
- In Blender plan view use outward face normals +X, (+X +Y) normalized and +Y. The outer faces are 90 degrees apart. The middle one points directly into the diagonal at 45 degrees. Rotate the entire bracket and its housing together around the pole. Place the three centers on the same arc around the shaft. Each front faces away from the shaft toward its own opposite waiting point.
- Keep the existing housing size. The previous 0.55 m projection and 0.115 m offset are superseded for this prototype. Start at 1.10 m pole axis to housing center. Increase in 0.05 m increments only if needed to clear adjacent visors and brackets, stopping at 1.30 m for owner review. Check actual meshes including bar-to-bar and pole contact. Allow deliberate joints only. Record center radius, outermost reach and lowest hardware elevation.
- Use the same removable head and rail unit for a single light, a perpendicular pair and a three-light cluster. Keep collars with the host once. Preserve independent symbol controls. Demonstrate the pair on the short arm post and the triple on the long one.
- This supersedes the stacked heights in [TASK-010](TASK-010.md). Keep its existing simulation data unchanged for now. Document the mismatch and the future importer rule to use direction and shared elevation instead of stacking. No generator edits or compatibility claim until the owner reviews the new envelope.

## Retained first-run design brief

The original build is complete. The following describes the reference assets. Reuse them and change only the pedestrian assembly and its review setup.

## What to build

Start from the [TASK-008 signal models and controls](../reports/TASK-008.md). Reuse the geometry and palette that already work. Inspect the existing files before choosing details. Prioritize a convincing silhouette, hardware that visibly connects and signals that read clearly at street level. Use [NYC signal poles](https://www.nycstreetdesign.info/node/599) for visual reference. Keep the simplified style of the surrounding furniture.

| Staged file | Design and fit in meters |
| --- | --- |
| TrafficPost.glb | Tapered metal upright, simple anchored foot, believable arm joint and end cap. Base diameter 0.30, origin at grade, arm along local +X with underside at 6.13. Keep adjustable reach. |
| VehicleSignal.glb | Red, amber and green lenses from top to bottom, individual shades and dark inactive lenses. Keep the mounting stem, bottom at 4.87 when assembled and overall height 1.26. Fit within 0.448 × 0.332 m in plan. |
| CrosswalkSignal.glb | Dark housing with a shallow visor, a recognizable white walker or orange hand and a rear bracket that meets the pole. Preserve independent state switching. Fit within 0.666 × 0.435 × 0.666 m. |


## One practical demonstration

Use the packed controls.py in the existing Furniture.blend as the starting point. Work on a copy in Workspace/TASK-011/ with a fresh run folder. Use the installed Blender in background mode. Keep the scripts and staged files together. No custom renderer or city regeneration.


Run the builder with the following command after setting $blender to the installed executable and $run to the fresh working directory containing build.py.

~~~powershell
& $blender --background --factory-startup --python-exit-code 1 --python "$run/build.py"
~~~

## Revised review evidence

Use a fresh Workspace/TASK-011 run folder. Save the revised CrosswalkSignal.glb, editable Signals.blend and one sheet with the two-head front, three-head front from the diagonal, overhead showing 0/45/90 degrees and one side close-up showing both rails. Check each direction separately at 0.64 m camera height. Verify equal heights, unobstructed symbols from their own approach, mounting contact and housing separation. Report any gap or overlap with a measured value. No city generation. Keep stage01 and published files intact.

## Done when

- Reimport each staged GLB alone and reopen Signals.blend. Verify dimensions within 5 mm, socket contact, no floating or overlapping housings and correct facing. Change the long arm to the short example and back. Check the pole stays fixed, the old heads disappear and the replacements align. Check 12 m reach once without rendering.
- Developer records the revision, source and output hashes, exact command, elapsed time, measurements and sheet location in the report. Auditor checks the staged files and views. Owner judges appearance and decides publication.

Leave the originals and shared lineup untouched pending publication approval. Defer the separate pedestrian-only pole, city import, junction collision repairs, Gazebo, controller logic, camera tuning and final file format. Escalate a mounting mismatch with the measured difference. No additional design passes.




Owner approval 2026-12-30 — “How about you go ahead and create a Blender demonstration showing off the first example?” Developer stages a single and a perpendicular pair with side mounts.

Owner approval 2026-12-30 — “Create a standalone crossing signal pole.” In progress for the Blender demonstration.
Standalone demonstration in review from 66431b3. Auditor checks the [assembly](../reports/TASK-011.md#standalone-crossing) and owner judges height.
Owner publication approval 2026-12-30 — “please add the individual models to the 3D Assets folders as .GLBs (in the same style as the others there), and add them to the final Furniture.blend file that is in that folder.” In progress.
In review — [Library publication](../reports/TASK-011.md#library-publication) from 0cd5f4e plus owner lineup. Auditor verifies published files and owner decides acceptance.
