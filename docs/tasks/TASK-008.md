# TASK-008 — Sidewalk furniture, variants and modular traffic equipment

**Status: Approved and Implemented**

**Owner approval 2026-12-28** - "Please go ahead and implement Task 008."

**Owner approval 2026-12-28** - "Yes, the seats look good. Don't forget to place each new model in the 3D Assets folder and add them to the Furniture.blend lineup. Continue with Batch B."

**Owner correction 2026-12-28** - "I meant it to be a series of parallel upside down U shapes all aligned in a row, not one large U shape."

**Owner approval 2026-12-28** - "Alright, you can proceed with Batch C."

**Owner correction 2026-12-28** - "Keep CheckpointB Render in the delivery folder. I will remove or relocate it myself." The owner requested the Big Cube balanced on a vertex in the style of Tony Rosenthal's Alamo.

**Owner approval 2026-12-29** - "You may go ahead with Batch D."

**Owner approval 2026-12-29** - "You may go ahead with creating Batch E."

**Next action** - Local A-E candidate on 65c23f46a597684d7a7a5ac09a9f4d10b0af2f1b is ready for independent Auditor checks and owner visual review. See the [report](../reports/TASK-008.md), [signal views](../../Workspace/TASK-008/E/E.png) and [inventory](../../Workspace/TASK-008/inventory.json). Owner retains CheckpointB Render.png.


## In plain English

Fill out the street furniture library using the colors and simple shapes from [TASK-007](../reports/TASK-007-round-two.md). A developer should be able to pick a chair, join planter sections into a row or fit a signal over a particular lane without remodeling the street.

Open any item alone or inspect the collection together in Blender. Look from a delivery robot's height to see whether the objects are easy to tell apart. Pay particular attention to the pedestrian signal. The owner decides whether the designs look right and are practical to reuse.

## Deliverables and ownership

Use `Workspace/TASK-008/` at the project root for all task work. Create it when implementation starts. Keep all new scripts, working models, trial exports, previews, logs, backups and checks there. Reuse existing project helpers in place. Record the handoff in the usual task and report documents.

Publish only verified standalone GLBs directly into [3D Assets](<../../3D Assets/>) and add those same models to the existing [Furniture.blend](<../../3D Assets/Furniture.blend>). Preserve the five original GLBs byte for byte. Before editing, record their hashes and back up the original scene under `Workspace/TASK-008/backups/`. Work on a separate copy in `Workspace/TASK-008/`, reopen and verify it, then replace the shared scene. Keep Blender backups and comparison sheets in the workspace. The destination folder may contain only finished GLBs and the single shared Furniture.blend. Verify its contents after publishing.

Supply one standalone GLB per catalog entry below, with its own editable mesh, materials and placement origin. GLB packages a model and its colors in one file. The two modular families also need reusable pieces or a documented Blender control to change size. Keep assembled examples in the scene. Avoid exporting every possible length.

## Catalog and suggested batches

| Batch | Required models | What to inspect |
| --- | --- | --- |
| A — Seating | Square and round tables, each with four legs and with one central post (four combinations). Single-post and four-post chairs. | Replace the original rectangular table with a square table. Check seat height, legroom, stability and matching finishes. Count the existing chair toward its matching style if it qualifies. Link it and preserve its file. |
| B — Street fixtures | Wavy bike rack, inverted-U bike rack, fire hydrant, modular row planter with short plants and with tall plants | Both racks need recognizable open spaces. Check hydrant outlets, planter joints and plant silhouettes. |
| C — Public spaces | Round fountain, square fountain, The Big Cube, The Big Sphere, The Big Donut | Make the fountains readable as basins with water. Keep the sculptures simple and grounded. Preserve the donut opening. |
| D — Transit and services | Bus shelter and separate bus stop sign, small kiosk | Show the sign beside the shelter. Keep the waiting area open. Make the kiosk a basic pushcart food stand with wheels, handle, and umbrella. |
| E — Signals | Vehicle traffic signal, modular cantilevered traffic post, **crosswalk signal** | Show the two signal types separately and together at a crossing. A cantilever is the horizontal arm supported from one side of the road. |

Treat the crosswalk signal as a required asset. Give it a pedestrian-facing housing with recognizable walk and stop symbols. Show both states separately using the same model with switchable materials or equivalent. Check that only the intended symbol is lit and that it reads from the opposite curb at 0.64 m camera height. Keep the vehicle head independently mountable and aimed at approaching traffic. Defer timing and controller logic.

## Dimensions and placement agreement

The map decides where furniture fits before Blender draws it. A pole can have a small base and a long arm above the street. A table needs space for its chairs. Use the physical shape for the model and keep waiting, seating, service and bypass areas clear. Never stretch an asset to fill a reserved area.

All measurements below are meters in plan view. Rectangles use local length along the frontage × depth across it unless specified. Round measurements are diameters. Use the generated center and orientation, independent of the review lineup. Check the actual generated polygon and variant when available. These are reference placements for the current corridor checkpoint. Preserve earlier checkpoint differences.

| Asset | 2D placement and modeling rule |
| --- | --- |
| Square and round tables, both support styles | Side or diameter 0.65 for bistro and 0.95 for standard. Provide both sizes through the same builder per design. Label the delivered size and verify both. Use the table part at the set center. |
| Both chairs | 0.48 across the seat × 0.50 front to back. Face the table. Seat centers are 0.61 from bistro centers and 0.82 from standard centers. Use the actual chair parts for orientation and position. |
| Both bike racks | 1.85 × 0.75 per complete rack. Keep feet and frame within the allocation. A single U can be narrower. Record actual dimensions. |
| Fire hydrant | 0.27 diameter base. Record outlet and cap projections separately and flag any low protrusion beyond the disk. |
| Short and tall row planters | One complete planter is 1.65 × 0.70. Use 1.65 pitch with ends included, total length 1.65 times count. Only count 1 is currently supported by the map. Record foliage spread separately. |
| Round and square fountains | Current round basin diameter ranges from 2.80 up to 4.00. Use 2.80 for the reference example and verify resizing. A square needs a square placement. Keep it preview-only until supported. |
| Cube, sphere and donut | Generated square side or circle diameter ranges from 1.80 up to 2.50. Use 1.80 as reference. Fit the entire sculpture including plinth into the assigned shape. Use the cube with a square and round forms with a disk where they fit. Preserve the existing obstacle area under the opening. |
| Bus shelter and sign | Shelter 3.20 × 1.05. Separate sign base diameter 0.22. Waiting rectangle 1.70 × 1.05 centered 2.50 along the curb from the shelter center. Sign center is 2.30 along the curb and 0.38 toward it from the shelter center. Use supplied positions when present. |
| Mobile food stand | Use the cart variant, 1.80 × 1.00, with 1.20 service depth and 0.90 queue depth. Keep those zones separate. A fixed kiosk uses 3.00 × 2.10 and needs its own model. |
| Cantilever post and vehicle head | The existing traffic light provides a 0.30 diameter pole site. Share that site. Derive arm and head offsets from actual approach positions. Housing, arm length and mounting heights are design assumptions. |
| Crosswalk signal | No separate 2D footprint. Prototype on the existing pole with an independently aimed mount. Document housing dimensions. Defer independent sidewalk posts until placement reserves their space. |

Sources: [street styles](../../src/engine/furnishings/furniture.js#L7), [bus stop geometry](../../src/engine/furnishings/furniture.js#L120), [plaza parts and size rules](../../src/engine/plazas/plaza-furniture.js#L60), [vendor profiles](../../src/engine/plazas/plaza-activity-settings.js#L5). Spacing is the separation between placements. Heights remain design choices unless specified by the generator.

### Existing models and future changes

The [round-two measurements](../reports/TASK-007-round-two.md) are full visible bounds. Bench 1.80 × 0.55 matches. Streetlamp 0.55 × 1.405 includes the arm, so check its base against the 0.24 diameter site. Trash can 0.524 × 0.524 exceeds the 0.52 square. Chair 0.510 × 0.501 exceeds the seat allocation. The 1.320 × 0.820 rectangular table has no matching standard table part. Preserve the originals. Use the square table in the new demonstration grouping. Build a correctly sized chair variant if needed. Flag incompatible originals as reference-only pending owner review.

Before modeling, create one small machine-readable inventory under `Workspace/TASK-008/` for the builder and checks. Record generator kind, variant, source rule, footprint shape and dimensions, placement point, facing, supported sizes and assumptions. Read exported constants where available. Check computed sizes against real output from the placement functions. Avoid maintaining a second independent set of defaults.

For each style compare reimported geometry at actual scale against the intended polygon in local coordinates. Record ground contact, low obstacles and elevated overhangs separately. Test both table sizes with chairs and the ends of the variable size ranges. A square of the same width as a circle protrudes at the corners. Check shape as well as dimensions. Record mismatches before publication and mark each variant compatible, preview-only or blocked. Recheck when either the source settings or mesh changes. Escalate differences affecting robot access to the owner. Keep these checks local to the task and link the inventory from the report.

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
