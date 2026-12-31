# TASK-011 — Signal assembly review

The revised post carries three independently aimed walking displays and an adjustable arm. The comparison sheet shows the old and new long arms, short arm, approach and both curb states. The Auditor checks the fit and the owner decides publication.

Local candidate based on 182aeac1d87ff48b3672634e8b4ba6724bf9f749. [Sheet](../../Workspace/TASK-011/stage01/Sheet.png) · [Signals.blend](../../Workspace/TASK-011/stage01/Signals.blend) · [SHA-256](../../Workspace/TASK-011/stage01/hashes.txt) · [Build log](../../Workspace/TASK-011/stage01/log)

Blender 5.3.1 took about 6 seconds. From the project root run

~~~powershell
$blender='C:/Program Files (x86)/Steam/steamapps/common/Blender/blender.exe'
$run='Workspace/TASK-011/stage01'
& $blender --background --factory-startup --python-exit-code 1 --python "$run/build.py"
python "$run/sheet.py"
~~~

Individual imports measured 2.600 × 0.300 × 6.370 m for the post, 0.448 × 0.332 × 1.260 m for the vehicle and 0.666 × 0.435 × 0.666 m for the pedestrian display. Reopening and switching 2.45 → 12 → 9.10 m reproduced the requested offsets within 0.001 mm. The stem reaches 4.87 + 1.26 = 6.13 m. The rear bracket starts at the 0.115 m collar and projects to 0.550 m including the visor. Housing bottoms are 2.20, 2.98 and 3.76 m. Contact and facing were checked by construction and rendered views. Independent mesh collision checks remain for review. One framing correction isolated the adjacent assembly and widened the curb views. The packed controls include vehicle_state(head, phase) with litRed, ochre and pine. The staged scene retains the previous long example hidden from rendering for comparison.
## Revised cluster

Three walking lights now sit side by side at one height. Each box has two yellow rails and short elbows. The Auditor checks fit and the owner judges the appearance and clearance envelope. [Comparison sheet](../../Workspace/TASK-011/stage02/Sheet.png) · [Editable scene](../../Workspace/TASK-011/stage02/Signals.blend) · [Removable unit](../../Workspace/TASK-011/stage02/CrosswalkSignal.glb)

Local build from a57e317e0a3420f88f13a64a7b25859ad57fc875 using the stage01 scene and packed controls. Blender 5.3.1 took 11.05 seconds. [Source and output hashes](../../Workspace/TASK-011/stage02/hashes.txt) · [Checks](../../Workspace/TASK-011/stage02/log) · [Builder](../../Workspace/TASK-011/stage02/build.py)

~~~powershell
$blender='C:/Program Files (x86)/Steam/steamapps/common/Blender/blender.exe'
$run='Workspace/TASK-011/stage02'
& $blender --background --factory-startup --python-exit-code 1 --python "$run/build.py"
python "$run/sheet.py"
~~~

The 0.666 × 0.325 × 0.666 m housing sits at radius 1.10 m. The complete imported unit measures 0.666 × 1.227 × 0.890 m. Maximum corner reach is 1.3722 m. Lower hardware clears grade by 2.088 m. The backs stand 0.897 m beyond the band edge. All bottoms align at 2.200 m and centers at 2.533 m. Adjacent housing bounding rectangles have at least 0.159 m clearance along their separating axis. The rails enter each shared collar by 5 mm at centerline. Elbows meet the box and rails flush.

Reopened mesh checks found zero intersections between detachable units or with the shaft and confirmed both band connections per head. Both symbols passed camera rays to the active pixel face centers at 0.64 m eye height from 8 m along each approach. The short post shows 0° and 90°. The long adds 45°. Arm adjustments passed at 2.45, 12 and 9.10 m. The previous post and vehicle files were copied directly and reimported. The existing socket elevations meet at 6.13 m.

TASK-010 still stacks heads with a 0.55 m projection. A future importer must group by pole, place each collar once and rotate each complete unit by its crossing direction at the shared 2.20 m elevation. The owner must approve the larger envelope before simulation integration.

## Side mount demonstration

The owner requested the first photo arrangement. Each display faces across its two rails. Open frames 1–3 for both posts, the single and the pair. Auditor reviews fit and owner judges the design. [Sheet](../../Workspace/TASK-011/side01/Sheet.png) · [Scene](../../Workspace/TASK-011/side01/Signals.blend) · [Hashes](../../Workspace/TASK-011/side01/hashes.txt) · [Log](../../Workspace/TASK-011/side01/log)

Local run from 9c2ab08c2d3082ada64b35878df3a03619009f3b using the preceding commands with $run='Workspace/TASK-011/side01'. Blender took 9.96 seconds. The builder reuses the stage02 setup and stage01 housing. Each 0.666 × 0.325 × 0.666 m box sits 0.56 m sideways at 2.20 m bottom elevation. The pair faces +X and +Y. Reopened mesh checks verified collar, rail and elbow contact, separate housings and perpendicular aiming. The approach renders use a 0.64 m eye height. The exported housing and generated rails are separate scene objects.

## Standalone crossing

Frame 4 shows a crossing light on a shortened mast. The owner can judge the cap height in the [preview](../../Workspace/TASK-011/standalone01/Standalone.png) or move the complete unit by selecting Crossing pole in the [scene](../../Workspace/TASK-011/standalone01/Signals.blend).

Local source 66431b3df04a42660fa6ce94c7d57576b82c3a1c. Run the original Blender command with $run='Workspace/TASK-011/standalone01'. Blender took 1.43 seconds. The 3.04 m cap sits 45 mm above the upper band. Housing bottom remains 2.20 m. Reopening confirmed both bands meet the shaft and rails and the box clears the shaft. [Hashes](../../Workspace/TASK-011/standalone01/hashes.txt) · [Log](../../Workspace/TASK-011/standalone01/log)

## Library publication

The owner approved the side mounts and standalone post for the [shared lineup](<../../3D Assets/Furniture.blend>). Frame 10 shows all three examples in Signals. [Preview](../../Workspace/TASK-011/library01/review.png) · [Hashes](../../Workspace/TASK-011/library01/hashes.txt) · [Checks](../../Workspace/TASK-011/library01/log)

Local source 0cd5f4e8ed89011a141e916a4dae6bba47f2e439 plus the owner-edited lineup. Blender 5.3.1 took 2.70 seconds. Run the [builder](../../Workspace/TASK-011/library01/build.py) with the preceding background command using library01, first with trailing -- post then without. Each GLB imported alone as one mesh. Reopening preserved all 35 scene objects and arm resizing worked.

TrafficPost and VehicleSignal use the approved short arm and vehicle head. CrosswalkPost includes the cap. For a single side mount place CrosswalkBracket at 2.20 m on the shaft and CrosswalkSignal at local (0.56, 0, 2.20) facing +Y. The pair in Blender shares one set of collars. The bracket GLB includes both collars, so use one collar set when combining brackets.
