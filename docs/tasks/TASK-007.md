# TASK-007 — Visual trial of five low-poly sidewalk models

**Status: In review**

**Owner approval 2026-12-28** - "Please implement TASK-007."

**Next action** - Auditor independently reviews [the trial and saved angles](../reports/TASK-007.md) at local candidate `bd7c72d161b0fb1c43184aa34bddba0538e1f0d0`. Blender import and camera checks are open. The owner decides acceptance or revisions after review.


## In plain English

Can we make our own street objects that look good together and hold up when you look closely? Build five models and put them on one short sidewalk. Let the owner walk around them in Blender, inspect each from any angle and see the street from a delivery robot's height.

The owner decides whether the style is appealing and whether anything looks accidentally distorted, floating, fused or unfinished. A passing technical check alone cannot settle that question. This trial will help decide whether to make more assets in this style.

## What to make

Create one original, simplified model of each item. Use a consistent level of detail, restrained materials and recognizable shapes. Spend detail on the parts that explain what the object is.

| Model | What to look for |
| --- | --- |
| Bench | Seat, back and supports meet cleanly. Start with the [existing bench footprint](../../src/engine/furnishings/furniture.js) of 1.8 × 0.55 m. |
| Bollard | A convincing base, readable cap and a silhouette distinct from a lamp post. |
| Streetlight | A grounded pole with a believable connection between the arm and lamp head. |
| Tree | A trunk supporting a simple crown. Check the underside from sidewalk height. |
| Building entrance | A door, frame, threshold and enough surrounding facade to judge scale. Keep the approach visible. |

Use meters and ground-level placement points. Check current generator dimensions where available and state assumptions for missing measurements. Give each model a descriptive name and make it separately selectable and reusable. Arrange them on a short sidewalk with a clear walking route. Keep the setting simple enough to judge the models.

## Deliverables and review

1. Supply an editable Blender scene or a reproducible Blender Python script that builds it in a fresh scene. If Blender is unavailable locally, provide Blender-importable meshes and a viewable preview from the same geometry. Document the shortest way to open or recreate the example and identify what still needs checking in Blender.
2. Show all five together from an elevated angle and from a robot camera. State the camera height. Include close views that reveal joins, backs and ground contacts. Use neutral lighting so shadows and surface defects are easy to see. Keep large local files in a fresh folder under Exports and link the exact location in the report.
3. Inspect from multiple sides for missing faces, unintended holes, flickering overlapping surfaces, stray pieces, implausible proportions and parts that intersect or float. Check dimensions and report triangle counts for context. No fixed polygon budget or automated visual score.
4. Developer records the revision, tools, commands, preview locations, assumptions and any unverified steps in the implementation report. Auditor independently checks the delivered geometry and views, recording specific concerns by object and angle. Owner can accept the set, request revisions to individual models or choose a different style.

## Boundaries

Keep the trial standalone. Leave generation rules, existing exports, checkpoints and pins untouched. The [city example](../TASK-005.md) is background only. The final 3D file format remains open. Defer the Blender addon, full-city import, asset variations, collision models, training labels and vision benchmarks. Use original geometry and avoid adding project dependencies or requiring paid plugins for this trial.
