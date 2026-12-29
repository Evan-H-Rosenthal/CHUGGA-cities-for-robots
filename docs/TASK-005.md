# Reading the city example, version 1

A delivery robot can reach the door of building 754. The crossing on that sidewalk has a walking connection to the other side of the road. The same robot cannot follow that crossing. An importer needs to keep all three answers, even when the pavement looks continuous. This [saved example](../test/fixtures/city-example/city.json) gives the Auditor a way to check them before the owner decides whether to accept [TASK-005](tasks/TASK-005.md).

## Run the example

From the repository root with Node 22.14.0 and dependencies installed (`npm ci` on a fresh checkout), run:

```sh
node --test test/task005-city-file.test.js
```

The [checks](../test/task005-city-file.test.js) print a fresh `Workspace/TASK-005-*/city.json` path. Open that file to inspect the saved records. Look for 19 passing checks. The command copies the example through the writer, reads the copy, checks landmarks and links against fixed expectations and tries malformed inputs. It runs without the browser, a city rebuild or a live server.

The [reader and writer](../src/contracts/city-example/city-file.mjs) use Node's file system and accept paths or file URLs. `readCity(path)` returns the parsed document. `writeCity(path, city)` validates first and creates a new UTF-8 JSON file. An existing destination raises an error. Supply ordinary JSON values.

## Reading order

1. Require `format: "city-example"` and integer `version: 1`. Reject other versions before interpreting geometry.
2. Read the frame, generation record, provisional traffic label and final robot configuration. A checkpoint identifies a menu version. A stage identifies a step within that version.
3. Index the features by their case-sensitive string `id`. Every ID is unique within this document. Resolve links by ID and check the target's kind after building the complete index. Feature order carries no meaning. The colon-separated names are opaque keys. Keep them during a copy or import. A new run, changed checkpoint, edit or recapture may reassign them. Scope external keys by document identity and local ID.
4. Reject missing required values, missing or mistyped references, duplicate IDs and unknown feature kinds. Report the offending feature or field. Never repair a link by picking the closest shape. The optional `building.use` can be omitted for unknown use. When present it must be a nonempty string. Unknown descriptive keys are ignored for interpretation and retained on copy. Null has meaning only where specified or inside opaque source arguments. Changes to required meaning need a new version.

## Frame and geometry

The city is 1,000 by 750 meters. The 69 by 40 m sample covers the inclusive rectangle `[568,15,637,55]` in city coordinates, ordered left, top, right, bottom. The city origin stays at the upper left `[0,0]`. Positive x goes right and positive y goes down. All positions are finite `[x,y]` pairs. Distances use meters, areas use square meters. `frame.elevation: null` means ground heights are unknown. A flat preview can choose a display plane. Preserve the unknown height when saving.

Geometry uses the familiar `type` and `coordinates` fields in a local plane. A LineString has at least two points. In a Polygon the first ring is the shell. Every later ring cuts a hole out of that shell. Rings have at least four positions, last equal to first. Read holes by order regardless of winding. Keep every JSON number at double precision. Offsets and delivery probes include sub-millimeter values. Coordinates retain the overlay engine's original digits. The example uses the existing [overlay rules](../src/engine/geometry/geometry.js) for clipping. There is no extra snap or conversion to degrees. The tests compare metric measurements within 0.00000001 m.

For a local Y-up view, for example, use `[x - 568, 55 - y]` and invert that transform on save. This reverses polygon winding. Keep hole membership and lane travel order explicit. The traffic light at approximately `[620.071,45.203]` should be about 10.275 m left of the doorway and slightly above it in the saved frame. A swap or flip of coordinates moves it to the wrong side.

## What the 14 records mean

The sample selects specific records in a window. Geometry touching an edge may continue outside. An artificial edge creates no door, junction, legal turn or barrier. Only one portion of the original robot region and two sidewalk parts are included. Preserve recorded full-city results when another route might leave the crop.

| Kind | Reader contract |
| --- | --- |
| street | Ordered city centerline, cropped to the window. `oneWay` specifies travel along increasing point order for the one-way example. |
| pavement | Physical paved area, including the part under a crossing. Markings and lane permissions are separate. |
| lane | Centerline, positive width and `street` link. Direction +1 follows the stored coordinates and -1 traverses them backward. No two-way shortcut. Parking lanes are omitted. |
| movement | Ordered candidate turn from one lane ID to another. Keep the path in travel order. The sample records a right turn at junction 33. |
| building | Final footprint with optional `use`. |
| entrance | Exterior door segment, threshold midpoint and separate robot delivery point. Links to its `building`, `sidewalk` and verified `robotCenter` region. The sample covers a successful outdoor delivery only. |
| sidewalk | Final pedestrian area near a probe. Excluded islands remain holes. |
| crossing | Painted shape over the referenced street. Each end has a `sidewalk` ID and approach point called a `probe`. `connected` describes a walking connection. `robotAccessible` and `minimumClearanceMeters` record the final robot check along the probe route. |
| obstacle | Physical signal footprint and center. `crossing` and zero-based `endIndex` identify its associated end. |
| robotCenter | Where the robot's center can fit with its safety margin. Boundaries already reflect the footprint and margin. Buffering a second time would discard valid positions. |

Feature geometry uses Polygon for areas, LineString for streets, lanes and movements, and named pairs for the entrance. Every listed kind appears in version 1. The reader checks record structure, reference types, directions, stages and dimensions. The example checks additionally exercise actual polygon topology, placement and source measurements. The file does not prove a complete route network.

### Two independent routes

- **Walking and delivery.** Follow `building:754` by finding `entrance:754:1` whose `building` field matches. The 1.10 m door has a threshold on the facade. The delivery point 0.743 m outside it lies on `sidewalk:entry` and in `robot:1`. The second end of `crossing:1113` names the same sidewalk. Its first end names `sidewalk:opposite`. Obstacle `obstacle:1113` is a traffic light at end 1, seen inside a sidewalk hole. The validator recorded walking connectivity and 0.672 m minimum width. The robot needs 1.185 m. Preserve the negative access result even though its center can fit at one approach. The example makes no claim that this signal alone caused the restriction.
- **Vehicle travel.** On `oneway:11`, `oneway:11:0:f0` leads from about `[574.954,50.986]` to `[583.464,32.877]`. Follow `turn:33:right` to `minor:72:2:f0`. The opposite lane `minor:72:2:b0` runs against stored point order. The movement has status `candidate`. Its endpoints come from junction approaches and may differ slightly from trimmed lane endpoints. Use the explicit `from` and `to` links. An unlisted movement is outside the example's coverage.

## Source and independent reproduction

The [source manifest](../Workspace/baselines/task002-3aa23cc/540810844/manifest.json) records seed `540810844`, checkpoint `mapgenerator-corridors`, the full generation revision and six effective stage arguments in [generation order](architecture.md#generation-checkpoints). Preserve the settings as a record of the run. The two SHA-256 values fingerprint the decompressed roads and clearance JSON bytes. The metadata records the original generation commit. The code candidate and handoff are recorded separately in the [task](tasks/TASK-005.md).

[Capture](../scripts/examples/capture-city-example.mjs) checks both fingerprints, reads provisional vehicle records from the [stage 2 road snapshot](road-export.md) and takes the furnished city and access results from stage 6, following the [park export](park-export.md). For robot width 0.569 m, length 0.678 m and margin 0.15 m on each side, the [clearance check](../src/engine/validation/clearance.js) fits a disk of diameter `hypot(width,length) + 2 * margin`. It reads the final connected region containing the delivery point. The approach width is a useful check. Reaching the correct component also matters.

For a one-time comparison with the original tracked evidence, run this additional command from the root. It compares the projection with the sample after parsing. Both original snapshots and the example stay in place.

```sh
node --input-type=module -e "import assert from 'node:assert/strict'; import {captureSample} from './scripts/examples/capture-city-example.mjs'; import {readCity} from './src/contracts/city-example/city-file.mjs'; assert.deepEqual(captureSample('Workspace/baselines/task002-3aa23cc/540810844'),readCity('test/fixtures/city-example/city.json'))"
```

This is an isolated example for a reader. Existing export buttons, pins, the stage worker and downstream tools keep their existing behavior. See [ADR-002](decisions/ADR-002.md) for scope and tradeoffs.
