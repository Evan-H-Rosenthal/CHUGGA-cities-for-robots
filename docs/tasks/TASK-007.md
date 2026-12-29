# TASK-007 — Visual trial, round two: modular sidewalk furniture

**Status: Approved and Implemented**

**Round two approval 2026-12-28** - "Task 007 has been revised. Please refer to it and go ahead with implementation."

**Next action** - Auditor independently checks [the second trial](../reports/TASK-007-round-two.md) at local revision `0725c599f44ee2de565f6eb985da3609d177bd9d`, including interactive orbit. Owner judges the style and whether to continue. No blockers.

## In plain English

The owner liked the first set's colors and shapes. Now we want to see whether a trash can, table and chair look at home beside the existing bench and streetlamp. Each piece should open by itself, and all five should appear together in one tidy Blender scene. If the chair needs a change, rebuild just the chair and refresh the scene.

The owner will judge whether the set looks good, feels consistent and avoids obvious modeling mistakes. We will also record how long the work takes and how many revisions it needs to decide whether this workflow is economical enough to repeat.

## Exactly six deliverables

Use a fresh folder under Exports and put only these six files in its delivery subfolder. GLB is a single-file 3D model that can carry its materials. This choice applies to the trial only. The final city format stays open.

| File | Direction |
| --- | --- |
| TrashCan.glb | New public sidewalk bin with an unmistakable disposal opening and simple, grounded body. |
| Table.glb | New outdoor table with believable supports and space for the chair. |
| Chair.glb | New freestanding chair with a readable seat and back. Check how it fits at the table. |
| Bench.glb | Reuse the original cedar slat bench, including its 1.80 × 0.55 m footprint. |
| Streetlamp.glb | Reuse the original curved lamp, including its 4.175 m overall height. |
| Furniture.blend | Assemble the five delivered files at natural scale in one editable scene. |

Keep the original deep green, warm wood and brass palette and simplified silhouettes. Use meters, document assumed dimensions and give each asset a ground-level origin. Preserve the first trial. Omit the tree, bollard, detailed entrance and surrounding street build. Defer even the entrance polygon until needed.

## Blender workflow and effort limits

Use the installed executable from PowerShell at the repository root:

~~~powershell
& 'C:\Program Files (x86)\Steam\steamapps\common\Blender\blender.exe' --background --factory-startup --python-exit-code 1 --version
~~~

The Auditor previously verified Blender 5.3.1 in background mode with the [original builder](../../experiments/sidewalk/build.py) and a low-resolution Cycles render using the RTX 4060 Ti through OptiX with CPU rendering disabled. The Steam version may change. Use the same executable with --background --factory-startup --python-exit-code 1 --python followed by the trial script. Use Blender directly for previews. If unavailable, pause and report the blocker before building any substitute.

- Reuse the existing model functions, palette and checks. Support building one named asset independently. Keep scene assembly separate so unchanged models can be reused. Document the exact commands for each operation.
- Start with one pass. Use at most two targeted correction rounds for visible or measured defects. Rebuild only affected assets. Stop for owner feedback before further polishing. Keep scratch files in one local run directory outside the delivery folder.
- Use one small comparison sheet with an elevated view, a rear angle and a robot-height view at 0.64 m. Use neutral lighting and a simple floor. Add detail views only to explain a specific defect. Skip custom rendering tools, extensive galleries and packaging.

## Acceptance and handoff

1. Import each GLB alone into a fresh Blender session. Verify one named editable mesh object per file, correct size, materials, orientation and ground contact. Multiple material slots are fine. Check for missing faces, floating pieces, unintended intersections and flicker.
2. Reopen Furniture.blend with the original GLBs unavailable to confirm the scene is self-contained. Expand the Outliner, Blender's object tree. Use a Furniture collection with exactly five clearly named mesh objects. Keep any floor, lights and cameras in a separate Review collection. Remove unused startup objects and duplicate imports. Verify that moving or hiding one prop leaves the others alone. Show the expanded tree in the report.
3. Rebuild one selected prop and confirm the other four files retain their hashes. Record total time, isolated rebuild time, number of iterations, Blender version, render device and any available owner-reported usage. The first trial took 23 minutes and reportedly used 37% of the five-hour allowance. Compare scope and costs honestly.
4. Developer records the revision, commands, dimensions, triangle counts, delivery path and preview in the implementation report. Preserve first-round evidence. Auditor checks the individual files and reopened scene. Owner decides visual acceptance and whether to continue this workflow.

Keep this experiment standalone. Preserve generator behavior, public exports and pins. Defer addons, full cities, asset variations, physics, training labels and simulator integration.
