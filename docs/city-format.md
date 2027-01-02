# City file format

Two programs can agree on where land ends and water begins by reading the same
saved geometry. This first profile describes terrain in a small UTF-8 JSON
document with the `.city` extension. The owner decides acceptance after the
reference file and validation checks in [TASK-012](tasks/TASK-012.md).

## Terrain profile 0.1.0

The following fields define the frozen profile. All distances are meters and
areas are square meters. Coordinates retain their original precision.
Unknown fields are rejected except inside the opaque objects described below.

| Field | Required type and meaning |
| --- | --- |
| format | String, exactly `chugga-city` |
| version | String, exactly `0.1.0` |
| profile | String, exactly `terrain` |
| source.kind | `authored` or `generated` |
| source.seed | Nonempty string |
| source.checkpoint | Nonempty string, `fixture` for authored files |
| source.revision | Null for authored files, full lowercase 40-digit Git hex for generated files |
| source.inputs | Ordered array of plain JSON objects containing effective stage inputs. Empty for authored files, at least one for generated files |
| frame.units | String, exactly `meters` |
| frame.origin | Coordinate pair, exactly `[0, 0]` |
| frame.x, frame.y, frame.z | Strings, exactly `right`, `down`, `up` respectively |
| frame.width, frame.height | Positive finite numbers |
| terrain.groundZ, terrain.waterZ | Finite numbers relative to grade, with waterZ below groundZ |
| terrain.land | Array of land records |
| terrain.water | Array of water records, possibly empty |
| terrain.greens | Array of green designations, possibly empty |
| Area record id | Globally unique lower-case ASCII ID with the matching `land:`, `water:` or `green:` prefix |
| Area record geometry | Polygon or MultiPolygon with local XY coordinate pairs |
| Water record kind | `river` or `coast` |
| Green record kind | `park` or `green` |
| Green record landId | ID of the containing land record |
| extensions | Optional opaque object keyed by nonempty producer names |
| diagnostics | Optional opaque object containing observations |

Only the header values determine the supported profile. Reject unknown header
values before reading the payload. Inputs, extensions and diagnostics contain
JSON values and may not carry required terrain state. Preserve them on reload.
IDs match `^[a-z][a-z0-9_-]*:[a-z0-9_-]+$`. Use source ordinals for generated
records and stable authored IDs for fixtures. Keep IDs unchanged on reload.

## Geometry and transforms

XY coordinates lie within the inclusive rectangle from zero to frame width
and height. Rings close exactly and contain at least three distinct vertices.
The first ring is the shell and subsequent rings are holes regardless of
winding. Reject zero-area and self-crossing polygons, invalid holes and invalid
multi-polygons. Land and water partition the frame. Shared edges are valid.
Positive-area overlaps within or between these layers and the symmetric
difference between their union and the frame use a tolerance of 0.000001 m².
Green areas lie within their named land and do not add another foundation.
Index IDs before resolving links.

The map uses clockwise radians from +X. In a right-handed Z-up scene map
`(x, y, z)` to `(x, -y, z)` and negate yaw. Reverse face winding once and
preserve hole membership. The inverse uses the same reflection and negation.
Use full precision throughout.

## Errors and serialization

Validation returns the original value or throws with a stable reason and field
path, including the offending ID when available. Reject unsupported JSON values,
missing fields, extra fields, invalid links and invalid geometry. Geometry
errors retain the source path. No silent repairs or rounding are allowed.

Canonical output sorts object keys by JavaScript code-unit order recursively,
preserves array order, uses native JSON numbers, two-space indentation, LF
and one trailing newline. Negative zero serializes as zero. Producers must
use unique object keys in input text. Node file writes use exclusive creation
and validate before creating a destination.

## Inspect the terrain example

Open the [200 m square map](terrain.svg) beside the [authored file](../test/fixtures/city/terrain.city).
The river surrounds a dry island. The park occupies part of the west bank, so
its area already counts toward the land total. Run these commands from the root
to check the bytes, areas, points and coordinate conventions.

~~~powershell
node scripts/build/build-mapgenerator.mjs
node --test test/city-contract.test.js
node --test test/city-contract.test.js test/task005-city-file.test.js
~~~

The [earlier city example](TASK-005.md) has its own reader.
