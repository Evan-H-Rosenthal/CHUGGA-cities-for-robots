# TASK-007 round two - Modular furniture

The bin, table and chair can now be changed one at a time alongside the original bench and lamp. The independent rebuild changed only the table file. Open the [one comparison sheet](../../Exports/TASK-007-modular-1798504291126/Comparison.png) to judge whether the new pieces belong together. The Auditor checks the six files next. The owner decides whether to keep the style and repeat the workflow.

## Open and inspect

Open [Furniture.blend](../../Exports/TASK-007-modular-1798504291126/delivery/Furniture.blend) directly in Blender. Frames 1, 2 and 3 show the elevated, rear and 0.64 m high robot views respectively, in the order top, lower left and lower right on the sheet. The robot height is a viewing assumption. The six local deliverables are in `Exports/TASK-007-modular-1798504291126/delivery/`. Select a named mesh and use Numpad / to isolate it. Disable Review in the Outliner to remove the studio setup from view.

Local implementation `0725c599f44ee2de565f6eb985da3609d177bd9d` on `0662931dbaa428dc7b92d0498755bf470f531da3`. The [script](../../experiments/sidewalk/furniture.py) reuses [round one's geometry helpers](../../experiments/sidewalk/build.py), palette, checks, bench and lamp. See the [original report](TASK-007.md) and [first audit](../audits/TASK-007.md). All origins are at grade, with local Z up in Blender and one unit per meter.

| Editable mesh | X by Y by Z in meters | Triangles | Inspection |
| --- | --- | ---: | --- |
| [Bench](../../Exports/TASK-007-modular-1798504291126/delivery/Bench.glb) | 1.800 x 0.550 x 0.890 | 824 | Cedar back and four shoes visible from behind |
| [Streetlamp](../../Exports/TASK-007-modular-1798504291126/delivery/Streetlamp.glb) | 0.550 x 1.405 x 4.175 | 1,044 | The arm extends toward the rear camera |
| [TrashCan](../../Exports/TASK-007-modular-1798504291126/delivery/TrashCan.glb) | 0.524 x 0.524 x 0.859 | 1,212 | 0.30 m opening with a dark well and a brass lip |
| [Table](../../Exports/TASK-007-modular-1798504291126/delivery/Table.glb) | 1.320 x 0.820 x 0.760 | 732 | The pedestal frees the near edge for the chair |
| [Chair](../../Exports/TASK-007-modular-1798504291126/delivery/Chair.glb) | 0.510 x 0.501 x 0.885 | 1,040 | Seat at 0.456 m. The front edge sits 0.02 m back from the top in plan |

The new dimensions are design assumptions. The seat has 0.222 m of vertical space to the underside of the support plate. At robot height the chair overlaps the table in projection. The elevated and rear views show the leg positions. One geometry correction widened the table plate from 0.584 to 0.700 m after the outer two boards missed it.

## Reproduce from the repository root

Choose an unused local directory. Run each check in a fresh Blender process. Assembly imports the existing files and replaces the review scene. Preserve manual edits with Save As first.

~~~powershell
$exe = 'C:/Program Files (x86)/Steam/steamapps/common/Blender/blender.exe'
$run = 'Exports/TASK-007-' + (Get-Date -Format yyyyMMdd-HHmmss)
function Trial {
  & $exe --background --factory-startup --python-exit-code 1 --python experiments/sidewalk/furniture.py -- $run @args
  if ($LASTEXITCODE) { throw 'Trial failed' }
}
Trial build
foreach ($name in 'Chair','TrashCan','Table','Bench','Streetlamp') { Trial check $name }
Trial assemble
Trial verify
Trial render
~~~

For an isolated edit use `Trial build Chair`, `Trial check Chair`, then `Trial assemble`. The render step uses Blender Cycles with OptiX and only the GPU enabled. The sheet combines three Blender renders at 12 samples per pixel. All scratch files sit outside delivery.

## Checks and effort

Blender 5.3.1, Windows, NVIDIA GeForce RTX 4060 Ti. The original material boundaries survive import. The reader uses the GLB indices because merging all equal positions combines the matching end rings of the lamp arm and pole. Each fresh session loaded one editable mesh with material slots, positive volume, closed oriented edges, nonzero faces and a minimum height of zero. The independent [surface log](../../Exports/TASK-007-modular-1798504291126/cross.log) and [contact log](../../Exports/TASK-007-modular-1798504291126/touch.log) cover decoded triangles. All 81 closed parts connect to ground directly or through other parts. No detected transverse intersections or duplicate outward faces. No visible gaps or flicker in the saved angles. Continuous interactive orbit remains an Auditor check.

Reopened the scene with all five GLBs moved out of delivery, then restored them. Changed position and visibility on each object in turn. The other four retained their transforms and visibility. Expanded collection contents from [the reopened file](../../Exports/TASK-007-modular-1798504291126/verify.log) follow.

~~~text
Scene Collection
  Furniture
    Bench
    Chair
    Streetlamp
    Table
    TrashCan
  Review
    Daylight
    Elevated
    Rear
    Review floor
    Robot
~~~

One modeling pass and one targeted table correction. The first camera setup looked away from the subjects and the next framing clipped the lamp. Two camera corrections brought all five into view. An isolated chair rebuild took 0.88 s and matched every file hash. The table rebuild took 0.96 s including process startup. The other four SHA-256 fingerprints stayed identical. Blender saved the scene despite a sandbox warning about the OS thumbnail cache. The final [render log](../../Exports/TASK-007-modular-1798504291126/render.log) records the device and camera saves.

Elapsed development time was approximately 9 minutes by the local clock, including setup and handoff. The [original comparison](../tasks/TASK-007.md) reported 23 minutes and 37% of a five-hour allowance. This run reused two models and covered fewer views. Round-two usage was unavailable. Elapsed time alone cannot establish an allowance saving. The trial runs independently, so generator tests and baseline generation were skipped.
