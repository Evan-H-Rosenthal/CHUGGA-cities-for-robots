# TASK-008 — Sidewalk furniture, variants and modular traffic equipment

**Status: Proposed**

**Next action:** Owner approves TASK-008 before the Developer begins. Confirm the proposed batch checkpoints and asset conventions below.

## In plain English

Fill out the street furniture library using the colors and simple shapes from [TASK-007](../reports/TASK-007-round-two.md). A developer should be able to pick a chair, join planter sections into a row or fit a signal over a particular lane without remodeling the street.

Open any item alone or inspect the collection together in Blender. Look from a delivery robot's height to see whether the objects are easy to tell apart. Pay particular attention to the pedestrian signal. The owner decides whether the designs look right and are practical to reuse.

## Deliverables and ownership

Use an Exports `Task 008/` folder as the working area. Create it when implementation starts. Keep all new scripts, working models, trial exports, previews, logs, backups and checks there. Reuse existing project helpers in place. Record the handoff in the usual task and report documents.

Publish only verified standalone GLBs directly into [3D Assets](<../../3D Assets/>) and add those same models to the existing [Furniture.blend](<../../3D Assets/Furniture.blend>). Preserve the five original GLBs byte for byte. Before editing, record their hashes and back up the original scene under `Task 008/`. Work on a copy there, reopen and verify it, then replace the shared scene. Keep Blender backup files in the working area.

Supply one standalone GLB per catalog entry below, with its own editable mesh, materials and placement origin. GLB packages a model and its colors in one file. The two modular families also need reusable pieces or a documented Blender control to change size. Keep assembled examples in the scene. Avoid exporting every possible length.

## Catalog and suggested batches

| Batch | Required models | What to inspect |
| --- | --- | --- |
| A — Seating | Square and round tables, each with four legs and with one central post (four combinations). Single-post and four-post chairs. | Keep the original rectangular table. Check seat height, legroom, stability and matching finishes. Count the existing chair toward its matching style if it qualifies. Link it and preserve its file. |
| B — Street fixtures | Wavy bike rack, inverted-U bike rack, fire hydrant, modular row planter with short plants and with tall plants | Both racks need recognizable open spaces. Check hydrant outlets, planter joints and plant silhouettes. |
| C — Public spaces | Round fountain, square fountain, The Big Cube, The Big Sphere, The Big Donut | Make the fountains readable as basins with water. Keep the sculptures simple and grounded. Preserve the donut opening. |
| D — Transit and services | Bus shelter and separate bus stop sign, small kiosk | Show the sign beside the shelter. Keep the waiting area open. Make the kiosk a basic pushcart food stand with wheels, handle, and umbrella. |
| E — Signals | Vehicle traffic signal, modular cantilevered traffic post, **crosswalk signal** | Show the two signal types separately and together at a crossing. A cantilever is the horizontal arm supported from one side of the road. |

Treat the crosswalk signal as a required asset. Give it a pedestrian-facing housing with recognizable walk and stop symbols. Show both states separately using the same model with switchable materials or equivalent. Check that only the intended symbol is lit and that it reads from the opposite curb at 0.64 m camera height. Keep the vehicle head independently mountable and aimed at approaching traffic. Defer timing and controller logic.

## Modular checks

- **Row planter:** Define a positive whole-number module count and a plant-height choice. Record the exact module pitch, end treatment, finished length formula and alignment points. Show 1, 3 and 5 sections with both short and tall planting. Check continuous walls, soil, end caps and matching joints without stacked internal faces. Reject invalid counts. Supply one reusable module for each planting style.
- **Traffic post:** Keep the upright fixed. Let the user adjust horizontal reach in meters and place signal heads independently along the arm. Accept actual lane-center offsets measured from the post so unequal widths and curb setbacks work. Document the mounting point, travel-facing axis, end allowance and supported reach. Demonstrate a short one-lane and longer three-lane setup, then move a head off center and shorten the arm again. Verify the attachment locations, clear height, and absence of gaps or floating heads. Reject impossible positions with a useful message. A static GLB stores one configuration. Preserve the editable controls or reproducible assembly script separately.

## Efficient production and review

Reuse the [modular builder](../../experiments/sidewalk/furniture.py), palette, geometry checks and [Blender workflow](TASK-007.md). Use the verified Steam Blender executable with background factory startup and OptiX where available. Keep the detailed doorway and street scenery out of the library.

1. Read [street dimensions](../../src/engine/furnishings/furniture.js), [bus placement](../../src/engine/furnishings/bus-shelters.js), [plaza furniture](../../src/engine/plazas/plaza-furniture.js) and [traffic approaches](../../src/engine/roads/intersection-traffic.js). Use meters and Blender Z up. Distinguish mounting footprint, visible overhang and space needed to use a fixture. Document assumptions where the generator lacks measurements. Give freestanding items ground origins and detachable heads named mounting origins.
2. Work one batch at a time. Reuse shared shapes and materials. Build only changed items. Run routine geometry checks together and inspect one compact comparison sheet per batch. Limit each batch to one initial pass and two targeted corrections. Pause for owner feedback if further design work is needed. Avoid repeated full-scene renders and custom preview infrastructure.
3. Record elapsed time, correction count and available usage per batch. The owner reported about nine minutes at Medium reasoning for TASK-007 round two with similar usage to the first trial. Time alone cannot establish cost. Offer a stopping point after the first batch for owner review before spending the remaining allowance.
4. Extend the existing furniture lineup in a single row along the X axis, grouped by family. Preserve the original models and existing review setup. Leave enough space between designs to see their silhouettes from the front. Keep related pieces together, including the shelter and sign, table and chair, and assembled signal examples. Use consistent ground height and face the walking side toward the same viewing direction. Add a wide view of the complete line and a robot-height view along it.
5. Keep the Blender Outliner tidy with named family collections under Furniture and a separate hideable Review collection for cameras, lights and floor. Make individual props easy to select and isolate. Refresh existing entries on reruns to avoid duplicates. Save all required materials inside the scene.

## Acceptance and handoff

- Provide a compact inventory linking every variant to its file, dimensions, triangle count, origin, facing direction and command to rebuild it. Identify reused assets and any differences from generator footprints. State which parts are editable in Blender and which require regeneration.
- In fresh Blender sessions import each asset and verify scale, materials, contact, orientation and geometry. Reopen the scene independently of the GLBs. Check the modular cases above and rebuild one variant without changing sibling files. Confirm the five original GLB hashes still match and the reopened shared scene contains every original and new design. Verify the original scene backup is available.
- Developer records exact revision, commands, batch costs, output paths, visual evidence and limitations. Auditor independently checks representative files from each family, both modular systems, pedestrian signal readability and the delivery inventory. Owner decides visual acceptance.

## Boundaries

This is standalone asset work. Variable-length planter placement and crosswalk signals remain future 2D features. Leave generator logic, signal behavior, public exports, pins and the final 3D city format untouched. Defer the Blender addon, full-city placement, simulation physics, training labels and model evaluations.
