# TASK-012 — The first reproducible .city file

**Status: In review** — Part 1 approved by owner 2026-12-26, “Please go ahead and begin implementation on Part 1 of Task 012.”

Two programs need to agree where the ground ends and water begins. Save a tiny map, open it again and check a known landmark and an island. A swapped axis or a filled hole should fail immediately. The owner decides whether these rules are a good foundation for [the planned city](../city-roadmap.md).

**Next action:** Developer specifies the terrain profile. Owner approval covers Part 1. Proposed against 520f547424d37e3d3cb2c788e12c941cd6cb07e0. [Inventory](../audits/AUDIT-002.md) · [Example decision](../decisions/ADR-002.md)

**Terra recommended** overall for validating geometry across two environments. One flat list. The tiny sample and serializer belong together because the sample proves the rules. The complete feature fixture and live generation depend on later fields and are deferred.

## 1. Specify the document — Luna-ready

Fixed field definitions. Add docs/city-format.md and link it from the architecture map under proposed contracts. Create src/contracts/city/ separately from the [example](../../src/contracts/city-example/city-file.mjs). Version 0.1.0 covers terrain only. Freeze this exact profile before extending it. Deliver a field table with required types, units and errors. Verify the document against the following literal cases.

| Required key | Meaning |
| --- | --- |
| format, version, profile | Exact strings chugga-city, 0.1.0, terrain. Reject unknown values before accessing payload. |
| source | kind authored or generated, seed nonempty string, checkpoint nonempty string, revision full lower-case 40-digit Git hex for generated or null for authored, inputs ordered array of plain JSON objects. Generated requires at least one effective stage input. Authored uses checkpoint fixture and empty inputs. |
| frame | units meters, origin [0,0], x right, y down, z up, width and height positive finite meters. Legal XY inclusive from zero to width and height. Use the [road conventions](../../src/engine/pipeline/stages/index.js) and the roadmap transform. |
| terrain | groundZ and waterZ finite, waterZ below groundZ. land, water and greens are arrays of records. Sum of land and water partitions the world. Empty water allowed. |
| area record | id, geometry. Water adds kind river or coast. Green adds kind park or green and landId pointing at its containing land. Green is a designation within land, never another foundation. |
| optional root keys | extensions is an opaque object keyed by nonempty producer names. diagnostics is an object of optional observations. Neither may contain required state. Preserve both. Reject other unrecognized fields outside opaque objects and inputs. |

Use lower-case ASCII IDs matching ^[a-z][a-z0-9_-]*:[a-z0-9_-]+$ with prefix land, water or green matching the array. Globally unique. Use source ordinal for generated records and authored IDs for fixtures. Keep IDs unchanged on reload. Never derive from Blender object names.

## 2. Validate the document — Terra recommended

Geometry needs careful edge checks. Implement validateCity(value) in src/contracts/city/validate.js. Reuse the [example's](../../src/contracts/city-example/city-file.mjs) path-based error style and [geometry utilities](../../src/engine/geometry/geometry.js) readGeometry and polygon predicates. No filesystem imports in shared modules. Return the original value or throw with a stable reason, field path and offending ID if available. No mutation or silent repairs.

Check header, types, arrays, finite numbers and bounds before geometry calls. Permit only Polygon and MultiPolygon with local [x,y] coordinates. First ring is shell, remaining rings holes regardless of orientation. At least three distinct vertices and exact closure. Reject zero area, self-crossings, holes outside and invalid multipolygons. Validate total coverage by testing positive-area land/water overlaps and symmetric difference of their union against the frame, each tolerance 0.000001 square meters. Shared edges are valid. Require no overlapping interiors within either layer. Verify green containment against its named land. Index IDs before resolving links. Catch geometry exceptions with the source path. Reject unsupported values that would be lost in JSON. No coordinate rounding.

Test a valid island, empty water, touching boundaries, missing field, unsupported version, duplicate ID, broken or wrong-kind land link, invalid hole, bow tie, outside point, gap, overlap and nonfinite input. Assert specific diagnostics. Stop on an unexpected precision failure and keep the failing geometry.

## 3. Read and write repeatably — Luna-ready

Implement parseCity(text) and serializeCity(value) in src/contracts/city/codec.js. Use JSON.parse then validate. Validate before writing. Recursively sort object keys by JS code-unit order. Preserve all arrays exactly, including point, seed input and feature order. Use native JSON numbers, two spaces, LF and one trailing newline. Treat negative zero as zero. Input text uses unique object keys as a producer requirement. No custom JSON parser. Provide Node-only readCity and writeCity in io.mjs using UTF-8 and exclusive creation like TASK-005. A rejected write leaves no new file. Test key reordering, repeat serialization, extension preservation, changed array order, invalid JSON, untouched existing destinations and a write/read in a fresh Workspace folder. Compare parsed records and canonical bytes. Same logical object order differences must not change bytes.

## 4. Supply the small reference and handoff — Luna-ready

Create test/fixtures/city/terrain.city by hand and test/city-contract.test.js. Frame 200 × 200, seed '42', authored source, grade 0 and water −0.40. Let the river be the strip x=80 through 100 for all y with a rectangular island cut out from (85,30) to (95,50). Represent the two banks in one MultiPolygon and the island in a separate land record. Put a 20 × 30 park at (15,60) on the left bank. Include an optional landmark in diagnostics at (17,63). Assert water 3800, land 36200 and park 600 square meters. Check (90,40) is dry, (90,70) wet, landmark maps to (17,−63,0), clockwise quarter-turn maps to negative quarter-turn, and both inverse transforms recover inputs. Include a separate all-land case. Use exact canonical text in Git and enforce LF for this fixture via a scoped .gitattributes rule if needed. Link the example and commands from the field guide.

Quick check: node --test test/city-contract.test.js. Final checks from root on Node 22.14.0 after npm ci in a fresh checkout:

~~~powershell
node --test test/city-contract.test.js test/task005-city-file.test.js
node --test (git ls-files test | Where-Object { $_ -match "\.test\.(js|mjs)$" })
npm run build
git diff --check
git status -sb
~~~

Prepare the engine with node scripts/build/build-mapgenerator.mjs before the test commands. Record the discovered inventory and any archive failures separately. Developer records candidate, fixture hash, exact results and skipped checks in the report. Auditor independently changes a land link, checks the island and compares saved bytes. Owner decides acceptance.

Keep application code, settings, seeds, terrain generation, historical exports, assets, dependencies and pins unchanged. No React, Blender, ROS or new production export in this task. Baseline generation is unnecessary for an isolated contract. If production wiring becomes necessary stop for approval and follow [replay](../baseline.md). Defer optional improvements once the listed checks pass.

## Part 1 handoff

The terrain field guide and profile constants are available for review. They describe the same metric frame, IDs and land/water partition. Validation and reference files remain for Parts 2–4.

**Next action** — Auditor reviews the [Part 1 report](../reports/TASK-012.md). Owner directs further implementation.
Owner instruction 2026-12-30 — 'Please go ahead and begin implementation on Part 2 of Task 012.' Developer implements validation.

Part 2 code revision 077f57d3e90ce1e9e8a8d77354a29648e333bbe1. See the [Part 2 report](../reports/TASK-012.md#part-2--validate-terrain). Auditor reviews the validator. Owner directs Parts 3–4.
Owner instruction 2026-12-26 — 'Please go ahead and begin implementation on Part 3 of Task 012.' Developer implements canonical I/O.

Owner instruction 2026-12-26 — “Please go ahead and begin implementation on Part 3 of Task 012.” See the [Part 3 report](../reports/TASK-012.md#part-3--canonical-file-io). Auditor reviews the codec. Owner directs Part 4.
Owner approved Part 4 on 2026-12-30 and requested a top-down SVG. Developer prepares the fixture and handoff.
Auditor reviews local candidate 4484ee10f2ad19289b453f9a9eb2c8d71a06aebe and [Part 4 evidence](../reports/TASK-012.md#part-4--reference-terrain). Owner decides acceptance.
