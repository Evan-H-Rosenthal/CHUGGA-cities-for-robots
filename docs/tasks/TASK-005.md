# TASK-005 — Define what a city file must preserve

**Status: In review**

**Owner approval 2026-12-27** - Owner explicitly approved TASK-005 and authorized local commits in this thread.

**Next action** - Auditor independently verifies local code `ebe4349eeea49cd989c3e6495d6844bbff2e3632` with the [report](../reports/TASK-005.md), [reader guide](../TASK-005.md), [example](../../test/fixtures/TASK-005/city.json) and [decision](../decisions/ADR-002.md). Owner decides acceptance and whether to resume feature development. No open blockers.

## In plain English

A city can look right in another program yet lose information a robot needs. A sidewalk might be visible but too narrow to drive on. Two lanes might touch even though traffic can only move one way.

The [example](../../test/fixtures/TASK-005/city.json) saves a building, its entrance, a nearby crossing and directed lanes. After reloading it, a reader can check where to deliver a package, which way traffic moves and why walking access alone cannot establish robot access. Run `node --test test/task005-city-file.test.js` to verify the file. Independent review and the owner's decision remain open.

## Scope and guidance

- Review the [architecture map](../architecture.md), [road export](../road-export.md) and [park export](../park-export.md). Define a small versioned agreement describing what a reader can rely on. Reuse existing representations where practical. Record consequential choices in a short [decision](../decisions/).
- Choose a deterministic example with a street, directed lanes, sidewalk, crossing, entrance and obstacle. Use final clearance for robot access. Explicitly label provisional traffic data.
- Specify metres, origin, axis directions, precision, polygon holes, unknown elevation, feature IDs and their lifetime, relationships, seed, checkpoint, revision, settings and robot dimensions. Distinguish physical pavement, walkable ground, robot-center space and directed travel.
- Provide a small example and focused writer and reader that run outside the browser. Document how readers handle unknown versions, optional fields and missing references.
- Defer the complete city format, Blender addon, meshes, simulator integration and migration of existing exports. Preserve public formats and pins.

## Acceptance and validation

1. Save and reload the example. Compare against independently specified coordinates, distances, IDs and connections. Use an asymmetric landmark to detect axis flips and a one-way route to detect reversed travel. Verify a walking connection can remain unavailable to the configured robot.
2. Test unsupported versions, duplicate IDs and a broken entrance reference. Each failure should identify the offending field or feature. Verify the optional-field policy.
3. Provide one command to run the example and checks. Document what a future importer can rely on. Run affected tests and builds. Follow [baseline rules](../../AGENTS.md) if generation or exported meaning is affected. Seek approval before expanding scope.
4. Developer links the sample, decisions, commands and candidate revision. Auditor independently checks the saved example and failure cases. Owner decides acceptance and whether to resume feature development.
