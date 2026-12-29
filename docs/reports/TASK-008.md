# TASK-008 - Street furniture and signals

The signals are ready for owner review. The [comparison sheet](../../Workspace/TASK-008/E/E.png) shows three arm lengths above the walk figure, stop hand and vehicle head. The lower views use a 0.64 m eye height. Both symbols were recognizable from the opposite curb with the inactive pixels dark. Independent review remains open.

## Batch E - Signals

Open [Furniture.blend](<../../3D Assets/Furniture.blend>) and expand Furniture / Signals. Frames 6 and 7 show the two curb views. Frame 8 isolates the vehicle by framing and frame 9 shows the assemblies. The street is implied by measured distances. The review line contains no road scenery. The two crossing examples share a pole between the pedestrian and vehicle signals in each case.

| File | Full dimensions in meters | Triangles | Placement |
| --- | --- | ---: | --- |
| [TrafficPost](<../../3D Assets/TrafficPost.glb>) | 2.600 x 0.300 x 6.351 | 1,104 | Pole axis at grade, 0.30 diameter base. Arm toward local +X. |
| [VehicleSignal](<../../3D Assets/VehicleSignal.glb>) | 0.448 x 0.332 x 1.260 | 1,416 | Bottom center beneath stem, Z 4.87. Top socket touches arm underside at 6.13. |
| [CrosswalkSignal](<../../3D Assets/CrosswalkSignal.glb>) | 0.666 x 0.435 x 0.666 | 8,448 | Bottom rear reference, Y 0.115 and Z 1.85. Back bracket meets collar at 2.09 to 2.27. |

Both heads face +Y toward the viewer. Rotate each about Z to its own approach or opposite curb. In world coordinates point the arm from pole to head, then align the head's +Y with the recorded facing separately. The frontal lineup uses a common viewing direction. Headings, height, finish and 0.45 m curb setback in the trials are design choices. Only the pole uses a ground site. The pedestrian housing projects 0.55 m from the axis at its far edge. It needs a clear space above the curb and has no independent generator placement. No timing or controller was added.

### Change the setup

In Blender's Scripting workspace open the packed text controls.py. Edit the two calls at the bottom and press Alt-P. Work on an upright post at unit scale. For example, replace the calls with

~~~python
configure(bpy.data.objects['TrafficPost'], 9.1, [2.05, 5.43, 8.55])
state(bpy.data.objects['CrosswalkSignal'], False)
~~~

Reach runs from pole axis to tip in meters, 0.8 through 12. Supply absolute lane-center distances along +X, at least 0.50 from the axis, 0.30 short of the end and 0.60 apart. Changing the list adds or removes vehicle heads. Shorten again with 2.45 and [1.975]. The pole stays fixed. True lights a white walker and False an orange hand. Shared pixels change color. Each display has its own materials. Meshes are individually editable. GLBs hold a static configuration with a walk face by default. Use the Blender controls for emission and state changes.

### Evidence and reproduction

Local candidate on 65c23f46a597684d7a7a5ac09a9f4d10b0af2f1b. [Inventory](../../Workspace/TASK-008/inventory.json) includes source hashes and actual generator output. Two straight test intersections used the production traffic planner. One incoming lane gave 1.975 m and two gave 5.025 and 1.975 m from the pole. The 6.10 and 14 m spans set the camera distances. The unequal three-lane case is synthetic. Clear height under vehicle heads is 4.87 m. The three assemblies passed reach, fixed upright and attachment checks including moving the middle head, shortening, restoring and rejecting five invalid setups. Fresh imports passed contact and crossing checks. The first correction split the shaft at the collar and seated the display shades. The second shortened the vehicle visors for visibility. One comparison sheet, Cycles 16 samples on OptiX RTX 4060 Ti, about six minutes through publication. Usage figures unavailable.

The [reopened delivery](../../Workspace/TASK-008/E/shared.log) contains 36 independent furniture meshes including repeated heads and posts. All 24 previous GLBs, the original scene backup and owner PNG verified. A single vehicle rebuild left sibling files intact. No generator changes or baseline replay. Auditor should check the material toggle, modular controls, mounting axes and previous batches against the local inventory. Owner decides visual acceptance.

From the repository root, verify the current hashes before regenerating. Use a fresh copy of the trial folder for rebuilds. The following uses Blender 5.3.1, Node 22.14 and Python with NumPy.

~~~powershell
python -B Workspace/TASK-008/E/release.py check
node Workspace/TASK-008/E/rules.mjs
function TrialE { & 'C:/Program Files (x86)/Steam/steamapps/common/Blender/blender.exe' --background --factory-startup --python-exit-code 1 --python Workspace/TASK-008/E/library.py -- @args }
TrialE generate
foreach ($name in 'TrafficPost','VehicleSignal','CrosswalkSignal') { TrialE inspectE $name }
python -B Workspace/TASK-008/E/touch.py
python -B Workspace/TASK-008/E/cross.py
TrialE line
TrialE verifyE
TrialE compare
TrialE generate VehicleSignal
TrialE shared
~~~

## Batch D - Transit and services

Local only on 65c23f46a597684d7a7a5ac09a9f4d10b0af2f1b. [Furniture.blend](<../../3D Assets/Furniture.blend>) reopened with 24 independent models even with staged imports unavailable. All 21 earlier GLBs and CheckpointB Render.png retained their hashes. [Inventory and source fingerprints](../../Workspace/TASK-008/inventory.json) supersede older publication checks.

- [Shelter](<../../3D Assets/BusShelter.glb>) measures 3.184 x 1.030 x 2.511 m. Open front and clear bypass at five generated stops.
- [Sign](<../../3D Assets/BusStopSign.glb>) has a 0.22 m base. Its 0.506 m panel starts 1.877 m up and extends beyond the base. The generator places the sign inside the waiting area. At all five stops the whole sign fits there with 0.795 m clear along the walking side.
- [Food cart](<../../3D Assets/FoodCart.glb>) measures 1.774 x 0.988 x 2.420 m including canopy. Service and queue areas stay clear. Use the cart variant only.

Grade-centered origins, +Y toward pedestrians. One shelter correction cleared rail and light overlaps. The import test uses a one-micrometre tolerance at the sign panel boundary after a rounding failure. The first isolated sign rebuild changed a file hash. A repeat matched the preceding run. Byte stability across sessions remains unconfirmed. All three fresh imports passed, 8,108 triangles total. Contact and crossing checks passed. About 12 minutes including verification. One two-view Cycles sheet, 16 samples, GPU. Independent review pending. Standalone assets only, generator replay skipped.

From repository root with Node 22.14, Python with NumPy and Blender 5.3.1 in PowerShell, run geometry checks before rebuilding the local trial scene. Back up trial outputs before regenerating.

~~~powershell
node Workspace/TASK-008/D/rules.mjs
function TrialD { & 'C:/Program Files (x86)/Steam/steamapps/common/Blender/blender.exe' --background --factory-startup --python-exit-code 1 --python Workspace/TASK-008/D/services.py -- @args }
TrialD generate
foreach ($name in 'BusStopSign','BusShelter','FoodCart') { TrialD inspectD $name }
python -B Workspace/TASK-008/D/touch.py
python -B Workspace/TASK-008/D/cross.py
TrialD line
TrialD verifyD
TrialD compare
TrialD shared
~~~

Verify the original delivery before regenerating with `python -B Workspace/TASK-008/D/release.py check`. The isolated export used `TrialD generate BusStopSign`.

## Batch C - Public spaces

[Open the Batch C comparison](../../Workspace/TASK-008/C/C.png). The lower row uses a robot camera 0.64 m above the floor. From left to right the pieces are the donut, sphere, cube, square fountain and round fountain. Open [the shared file](<../../3D Assets/Furniture.blend>) at frame 4 for the entire row, or frame 5 for the low view along it. The existing Review group holds the lights, floor and cameras. In Furniture, isolate Public spaces. The owner judges the five silhouettes and water treatment.

| Standalone GLB | Reference X x Y x height (m) | Triangles | Site and finish |
| --- | --- | ---: | --- |
| [Round fountain](<../../3D Assets/FountainRound.glb>) | 2.80 x 2.80 x 1.429 | 3,780 | Disk. Four blue jets land in a recessed basin |
| [Square fountain](<../../3D Assets/FountainSquare.glb>) | 2.80 x 2.80 x 1.429 | 2,604 | Square preview only. Fails the map's circular placement at the corners |
| [The Big Cube](<../../3D Assets/BigCube.glb>) | 1.80 x 1.80 x 1.905 | 112 | Square. Corner-balanced terracotta block |
| [The Big Sphere](<../../3D Assets/BigSphere.glb>) | 1.80 x 1.80 x 1.886 | 1,976 | Disk. Faceted jade finish with flattened contact patch |
| [The Big Donut](<../../3D Assets/BigDonut.glb>) | 1.80 x 1.80 x 1.885 | 2,108 | Disk. Vertical amber ring with a brass inner surface |

The [placement rules](../../src/engine/plazas/plaza-furniture.js#L85) supply the span, center and tangent. Local X follows the tangent. The donut faces local -Y before a 14 degree display turn. All five pivots are at the center at grade. Heights, colors, jets and 0.257 m sculpture plinths are design assumptions. The water is static opaque geometry. Edit each mesh and its colors in Blender. Regenerate to change span. The square fountain requires separate square space and has no generator mapping. The donut's reference opening is about 0.623 m wide. The entire disk below remains reserved.

All 15 fresh Blender imports passed at 2.80, 3.40 and 4.00 m for both basins and 1.80, 2.15 and 2.50 m for each sculpture. The last sizes test the upper limits inclusively. Tests used [actual placement results](../../Workspace/TASK-008/C/rules.mjs), checking every vertex including the base against each polygon. All three squares for the square fountain predictably exceeded the mapped disks. All fit the corresponding square previews. No projection outside the other mapped shapes. Downward rays from above both basins found water at 0.391 m under a 0.493 m rim. Nine sight lines through each donut cleared the eye. Downward rays hit the reserved base.

### Owner revision - cube on one corner

The cube now rests on its lowest corner with the opposite corner directly above it. A small triangular face at the tip gives it a real contact surface of about 15 square centimeters. The square plinth, clay finish and ground origin stay the same. The [revised sheet](../../Workspace/TASK-008/C/C.png) shows the contact in the lower row.

One targeted correction in about two minutes. On the same base and Blender device, ran `TrialC generate BigCube`, `TrialC limits BigCube`, then `TrialC audit BigCube` with reference, middle and upper in separate sessions. Verified 1.80, 2.15 and 2.50 m squares, positive volume, centered support, [contact](../../Workspace/TASK-008/C/Corner/touch.log) and [surface crossings](../../Workspace/TASK-008/C/Corner/cross.log). Run `TrialC tip` from the [pre-change copy](../../Workspace/TASK-008/C/Corner/Furniture.blend), followed by `TrialC reopen` and `TrialC compare`. After publication `TrialC shared` reopened all 21 meshes and checked the bearing patch. Compared with [the saved hashes](../../Workspace/TASK-008/C/Corner/before.json), only BigCube.glb and Furniture.blend changed in delivery. The owner chose to keep the existing PNG there.

### Reproduce in a new local trial

The [workspace script](../../Workspace/TASK-008/C/city.py) reuses the Batch A and B writer and checks. The [profiles and sweeps](../../Workspace/TASK-008/C/models.py) define the new geometry. From the repository root use the existing Blender path below with a separate copy of the local workspace. Keep the saved [prior scene](../../Workspace/TASK-008/C/prior.blend) and original evidence. The saved [inventory](../../Workspace/TASK-008/inventory.json) records the exact local inputs and hashes on base `65c23f46a597684d7a7a5ac09a9f4d10b0af2f1b`. Work is local only.

~~~powershell
$folder = 'Workspace/TASK-008/C'
function TrialC {
  & $exe --background --factory-startup --python-exit-code 1 --python "$folder/city.py" -- $folder @args
  if ($LASTEXITCODE) {throw 'Batch C failed'}
}
node "$folder/rules.mjs"
TrialC generate
TrialC limits
foreach ($key in 'BigCube','BigSphere','BigDonut','FountainRound','FountainSquare') {
    foreach ($case in 'reference','middle','upper') { TrialC audit $key $case }
}
python -B "$folder/touch.py"
python -B "$folder/cross.py"
TrialC line
TrialC reopen
TrialC compare
TrialC shared
python -B "$folder/release.py" check
~~~

Use `TrialC generate BigSphere` for one standalone reference or `TrialC resize BigSphere 2.2` for an isolated sample in sizes/. The [import results](../../Workspace/TASK-008/C/results.log), [support check](../../Workspace/TASK-008/C/touch.log) and [surface check](../../Workspace/TASK-008/C/cross.log) cover orientation, scale, materials, positive volume, closed shells, support paths and intersecting faces. Blender [reopened the copy](../../Workspace/TASK-008/C/independent.log) with the staging folder temporarily unavailable. [Post-publication verification](../../Workspace/TASK-008/C/shared.log) found 21 distinct editable meshes with no external library references. The shared scene and five GLBs match the candidate byte for byte. All 16 older GLBs and both scene backups passed hash checks.

One initial design pass, zero geometry revisions. Corrected the verifier's assumed scene count to include the five existing cameras, review floor and sunlight. About eight minutes including setup and evidence. An isolated BigDonut rebuild took 1.03 s and reproduced all five hashes. The [single sheet](../../Workspace/TASK-008/C/C.png) used Blender 5.3.1 with Cycles OptiX on an RTX 4060 Ti at 16 samples. Usage was unavailable. Owner visual acceptance and independent orbit review remain open. No city pipeline changes. Baseline replay was outside this standalone batch.

One folder exception remains. The [incoming record](../../Workspace/TASK-008/C/before.json) includes an existing owner PNG. It remains byte-identical in the delivery folder at the owner's request. The existing render stays in place by owner instruction.

## Owner correction - parallel rack

The [updated rack view](../../Workspace/TASK-008/B/Parallel/Row.png) supersedes the single wide U in the original comparison. Three independent arches share one editable mesh. Their centers are 0.836 m apart along the curb. Each opening measures 0.526 m between the uprights. Six foot plates sit at grade. The complete rack fits inside 1.85 by 0.75 m. This checks the hardware alone. A parked bike needs additional space.

Rebuilt only RackU with `Trial make RackU` and `Trial inspect RackU`. Checked six uprights, the three arch positions, import bounds, closed faces, surface crossings and support contact. Used `Trial replaceU` on [a separate copy](../../Workspace/TASK-008/B/Parallel/Furniture.blend), then `Trial verify`, `Trial showU` and `Trial published`. The new view uses one Blender camera to check the requested correction. The [previous hashes](../../Workspace/TASK-008/B/Parallel/before.json) confirm that only RackU.glb and Furniture.blend changed in delivery. Owner-directed revision after the initial batch. No other designs changed.

## Batch B - Published locally

The [inventory](../../Workspace/TASK-008/inventory.json) records geometry, hashes, commands and placement cases. The [builder](../../Workspace/TASK-008/trial.py), [shapes](../../Workspace/TASK-008/B/shapes.py) and [rules](../../Workspace/TASK-008/B.mjs) are local under Workspace/TASK-008, ignored by Git. Base 65c23f46a597684d7a7a5ac09a9f4d10b0af2f1b includes the earlier helpers. The checkout also contains unrelated edits. Check the inventory's input hashes before reproducing. Generated widths follow [street styles](../../src/engine/furnishings/furniture.js#L13) and [plaza placements](../../src/engine/plazas/plaza-furniture.js#L72). Heights and finishes are trial choices. Local X runs along the curb, negative Y toward the street, origin at ground center.

| Design | Width x depth x height in meters | Triangles | Inspection |
| --- | --- | ---: | --- |
| [Wave rack](<../../3D Assets/RackWave.glb>) | 1.832 x 0.190 x 0.965 | 1,692 | Three upper loops |
| [Inverted U](<../../3D Assets/RackU.glb>) | 1.820 x 0.738 x 0.949 | 1,908 | Three parallel hoops across the short axis |
| [Hydrant](<../../3D Assets/Hydrant.glb>) | 0.270 x 0.270 x 0.722 | 1,228 | Three capped ports. Main coupling toward negative Y |
| [Short planting](<../../3D Assets/PlanterShort.glb>) | 1.650 x 0.700 x 0.766 | 1,712 | Foliage spread 1.455 x 0.513 |
| [Tall planting](<../../3D Assets/PlanterTall.glb>) | 1.650 x 0.700 x 1.314 | 1,712 | Foliage spread 1.455 x 0.513 |

Both racks retain the full 1.85 x 0.75 reservation. The hydrant foot reaches radius 135 mm, outlets including nuts 129.72 mm and upper cap 111 mm. No low part projects outside the disk. All five fit their local polygons. The original rectangular table, chair and trash can remain reference-only. The original lamp's 120 mm base radius fits its disk, with its arm overhead.

The two standalone planters have closed ends. Use the builder for rows so soil and panels span the joints. Only the two outer ends receive caps. Align the center to the row midpoint and mark local X from -0.825 N to +0.825 N every 1.65 m. Both plant heights measured 1.65, 4.95 and 8.25 m including ends for N = 1, 3 and 5. Only N = 1 has current map support. Invalid counts including zero, negative, fractional and boolean values failed. Runs are in B/runs inside the trial folder.

### Repeat with the Trial function below

Use a fresh local copy with the saved inventory and original backup. Assembly starts from the backup each time. Keep manual changes in a separate file. The commands read existing files unless a build is requested.

~~~powershell
Trial make RackWave RackU Hydrant PlanterShort PlanterTall
Trial rows
foreach ($name in 'RackWave','RackU','Hydrant','PlanterShort','PlanterTall') {
    Trial inspect $name
    if ($name -like 'Planter*') { Trial inspect $name 3; Trial inspect $name 5 }
}
Trial assemble
Trial verify
Trial render
Trial published
python -B Workspace/TASK-008/publish.py check
~~~

For one object use `Trial make Hydrant`. For a longer model use `Trial row tall 3` or `Trial row short 5`. Each GLB is a separately editable mesh. Use Edit Mode to select connected pieces. Frame 4 shows the row. Frame 5 looks down it from 0.64 m. Frames 1-3 retain the original setup. The comparison isolates this batch. Placement in the lineup is illustrative.

Blender 5.3.1 with Cycles OptiX on RTX 4060 Ti. Fresh imports checked materials, scale, orientation, ground, manifold edges and nonzero faces. Tested vertices against the actual polygon outlines. [Shell contacts](../../Workspace/TASK-008/B/touch.log), [triangle crossings](../../Workspace/TASK-008/B/cross.log), [row contacts](../../Workspace/TASK-008/B/trows.log) and [row surfaces](../../Workspace/TASK-008/B/xrows.log) passed. Run `python -B Workspace/TASK-008/cross.py` and `python -B Workspace/TASK-008/touch.py` and repeat with the two filenames under B/ using local NumPy. Continuous wall and soil faces bridge the interior stations. No duplicated internal caps or floating components found. Orbit checks remain for the Auditor.

The working copy reopened independently with all eleven source GLBs temporarily moved aside. Reopened the published file and verified sixteen separate meshes in Furniture, the two chairs facing the square table, hydrant outlet facing the walking side and a separate Review collection. The destination has exactly sixteen GLBs plus the scene. Five original GLB hashes and the backup match the starting record. No map, baseline or existing export edits.

About 11 minutes including verification. One initial build and two targeted corrections. Fixed overlapping plant root triangles, then enlarged the front coupling and corrected Blender's imported rotation mode. The first robot view made the hydrant look like a bollard. Blender buffers were reused during sheet setup. Owner usage data unavailable.

## Batch A - Owner approved and published

Open [Seating.blend](../../Workspace/TASK-008/Seating.blend). Frame 4 shows the row, frame 5 looks along it at robot height. The original review setup stays on frames 1 to 3. Under Furniture, Seating contains six new individual meshes. The older chair and rectangular table remain hidden in Reference only. The three other originals are visible under Originals. The [comparison](../../Workspace/TASK-008/A.png) isolates seating and turns the chairs toward the camera. The assembled pair faces the square table at the actual placement centers.

Base `65c23f46a597684d7a7a5ac09a9f4d10b0af2f1b` with unrelated edits in the shared checkout. Workspace scripts and outputs are local and ignored. Exact [candidate hashes](../../Workspace/TASK-008/checkpoint.sha256), [file hashes](../../Workspace/TASK-008/staged.sha256), [inventory](../../Workspace/TASK-008/inventory.json), [scene backup](../../Workspace/TASK-008/backups/Furniture.blend) and [six staged meshes](../../Workspace/TASK-008/stage/). Published with B after owner approval. The [original chair](<../../3D Assets/Chair.glb>) exceeds the new seat polygon. Keep it, the rectangular table and oversized trash can as references. Only the 0.24 m lamp foot occupies the pole disk. The arm reaches over the street.

All new origins are at grade, centered on the part. Tables follow local X. Chair fronts point along local +Y. Heights and support designs are assumptions. Both chair seats are 0.456 m high with 0.218 m to the underside of the table frame. The 0.65 m bistro and 0.95 m standard boards leave 35 and 95 mm respectively from the allocated seat edge. Feet stay under each top. The chair plate stays below the seat. This is a visual fit check.

| File in stage | Standard dimensions in meters | Triangles | Bistro triangles |
| --- | --- | ---: | ---: |
| [TableSquarePost.glb](<../../3D Assets/TableSquarePost.glb>) | 0.95 x 0.95 x 0.76 | 732 | 644 |
| [TableSquareLegs.glb](<../../3D Assets/TableSquareLegs.glb>) | 0.95 x 0.95 x 0.76 | 1056 | 968 |
| [TableRoundPost.glb](<../../3D Assets/TableRoundPost.glb>) | 0.95 x 0.95 x 0.76 | 812 | 788 |
| [TableRoundLegs.glb](<../../3D Assets/TableRoundLegs.glb>) | 0.95 x 0.95 x 0.76 | 1136 | 1112 |
| [ChairLegs.glb](<../../3D Assets/ChairLegs.glb>) | 0.48 x 0.50 x 0.885 | 1040 | Same model |
| [ChairPost.glb](<../../3D Assets/ChairPost.glb>) | 0.48 x 0.499 x 0.885 | 1112 | Same model |

## Replay and evidence

From the root in PowerShell, use a fresh workspace copy containing [rules.mjs](../../Workspace/TASK-008/rules.mjs), [trial.py](../../Workspace/TASK-008/trial.py) and backups/Furniture.blend. The existing furniture helpers load from the repository. Preserve this checkpoint.

~~~powershell
$exe = 'C:/Program Files (x86)/Steam/steamapps/common/Blender/blender.exe'
$d = 'Workspace/TASK-008'
node "$d/rules.mjs"
function Trial { & $exe --background --factory-startup --python-exit-code 1 --python "$d/trial.py" -- $d @args }
Trial build
foreach ($file in (Get-ChildItem "$d/stage/*.glb")) {
    Trial test $file.BaseName standard
    if ($file.Name -like 'Table*') { Trial test $file.BaseName bistro }
}
Trial build ChairPost
Trial assemble
Trial verify
Trial render
~~~

Use `Trial build TableRoundLegs` to replace just that design. Bistro tests write the smaller table under bistro/. Save the blend separately before rerunning assembly. Review positions are illustrative.

Blender 5.3.1, Cycles OptiX, 10 samples. [Placement cases](../../src/engine/plazas/plaza-furniture.js#L97) supplied actual part polygons. Fresh imports passed topology, material and ground checks. Checked vertices at both sizes against square and circular polygons, with all generated chair directions. Fixed a 9.48 mm chair centering error on the first measured pass. Fixed the test reader selecting standard instead of bistro and accounted for opposite polygon winding. [Crossings](../../Workspace/TASK-008/cross.log) and [contact checks](../../Workspace/TASK-008/touch.log) passed for the six reference GLBs. Reopening with staged GLBs unavailable retained all eleven meshes. Rebuilding ChairPost alone took 0.98 s and reproduced all six hashes. The original scene and five hashes still match [the starting record](../../Workspace/TASK-008/before.json).

About 8 minutes including preparation, one geometry correction, one comparison sheet. Owner usage data unavailable. No pipeline or baseline changes. The Auditor checks the completed collection.
