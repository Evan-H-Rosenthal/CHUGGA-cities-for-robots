# TASK-011 — Robot-view traffic and pedestrian signal models

**Status: Proposed**

Drivers should see which lane a light controls. A delivery robot at the opposite curb should see a recognizable hand or walking person, even when three displays share a corner. Rework the existing Blender models, put them on actual TASK-010 placements and compare the old and new views. The owner decides the visual style and whether to publish replacements.

**Next action:** Owner approves this task separately. Developer starts once TASK-010 has a stable mounting record. Record the exact candidate and asset hashes. Stop if the two disagree about mounting space.

**Terra recommended** for the overall task because realistic signal faces and mounting fit require visual judgment. One flat list, one review. Keep existing assets available until the owner approves replacement.

## Design agreement

Follow [TASK-010](TASK-010.md#shared-mounting-dimensions) and the [measured models](../reports/TASK-008.md#batch-e---signals). Use [FHWA Part 4, chapters 4D and 4I](https://mutcd.fhwa.dot.gov/pdfs/11th_Editionr1/part4r1.pdf#page=77) for signal appearance and mounting context. Use the [NYC pole examples](https://www.nycstreetdesign.info/node/599) for the M-2A and S-1A support roles. These are visual references. Asset dimensions, brackets and examples below are simulation choices. No claim of regulatory compliance.

### 1. Freeze the fit — Luna-ready

This is a fixed measurement comparison. Locate the TASK-008 Batch E sources in Workspace/TASK-008/E and the three GLBs linked in the report. Hash the originals and Furniture.blend, back them up in Workspace/TASK-011/backups and keep scripts, trials and evidence under Workspace/TASK-011. Use Blender background mode and the [existing workflow](TASK-007.md). Record the installed version. Check all dimensions in meters with Blender Z up. Compare the TASK-010 constants with the measurements below before modeling. Escalate missing inputs or incompatible origins.

### 2. Rebuild the supports — Terra recommended

Asset joins require moderate geometry work. Retain TrafficPost.glb at grade with arm along +X. Use a tapered octagonal shaft, recognizable service cover, anchor plate, cap and simple bolted arm connection. Keep the 0.30 m base, 6.13 m arm underside and adjustable reach through 12 m. Reuse the existing assembly controls. Change only the horizontal span when adjusting reach. Add PedestrianPost.glb with a round shaft, same base envelope, collar mounts and adjustable top 0.10 m above the highest housing. Check the shortest and longest saved arms and a standalone post. Keep the arm out of the pedestrian-only model.

### 3. Rebuild the faces — Terra recommended

Recognition depends on proportions and contrast. Keep VehicleSignal.glb within 0.448 × 0.332 × 1.260 m with a top socket meeting the arm and bottom at 4.87 m. Use three vertically ordered nominal 12-inch lenses (0.305 m), red above yellow above green, dark recessed inactive lenses, individual visors, housing seams and mounting stem. Include separate named material controls for red, yellow, green and dark.

Keep CrosswalkSignal.glb within 0.666 × 0.435 × 0.666 m. Use a dark square enclosure, shallow hood, rear bracket and high-contrast raised palm and walking silhouette. Use one white walking person or one orange hand at a time on the same face. Aim for a 0.30 m symbol height. Use original geometry or masks. Keep the inactive symbol dark and hidden in the front view. Include a dark state. Preserve both heads' local +Y toward the viewer. Preserve the rear reference 0.115 m from the pole axis and the 0.55 m maximum projection. Place the lowest bracket or housing bottom at 2.20 m. Stack upward by 0.78 m per additional display. Document any required origin correction before changing it. Avoid tiny details that disappear from the curb.

### 4. Assemble and check — Luna-ready

Use fixed inputs and mechanical checks. Load one ordinary shared corner, one dedicated pedestrian post and one scramble corner from a saved TASK-010 layout. Convert map (x,y) to (x,-y) relative to a local origin. Rotate local +X along the arm and each head's +Y along its own converted facing. Use the exported mounting height once. Verify each socket touches its host, no detached parts or intersecting housings, and the three scramble faces point toward their distinct destinations. Compare positions within 0.005 m and directions within one degree. Reimport each GLB separately and reopen the self-contained staging scene with source files unavailable.

Use one compact sheet with a driver view, opposite-curb views at 0.64 m under daylight and dim lighting, and an oblique corner view. Show both pedestrian states from identical positions and all three vehicle colors. Record distances, lens and render settings. Owner should be able to distinguish the active states and which crossing each display serves. No camera optimization, recognition benchmark, controller, city importer or generator edits.

### 5. Deliver and stop — Luna-ready

Run the existing batch builder and checks using the installed Steam copy of Blender with --background --factory-startup --python-exit-code 1 --python followed by the script path. Document exact runnable commands and counts in the report. Limit corrections to two targeted attempts before returning visual questions. Present staged files for owner review. After explicit publication approval replace only the three signal GLBs, add the pedestrian post and refresh the Signals collection in the existing Furniture.blend under the existing GLB directory linked in the measurement report. Preserve unrelated assets and scene organization. Verify published hashes against reviewed copies. Auditor independently checks orientation, mounting fit, views and file scope. Owner decides acceptance. Defer optional refinements.
