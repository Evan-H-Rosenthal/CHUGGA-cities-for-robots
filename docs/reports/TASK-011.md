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
