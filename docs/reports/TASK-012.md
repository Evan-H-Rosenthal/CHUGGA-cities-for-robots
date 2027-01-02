# TASK-012 — City file foundation

The terrain profile now defines how programs describe land, water and parks in the same coordinate frame. Review the field guide and constants before continuing with validation.

## Part 1

The [field guide](../city-format.md) specifies version 0.1.0, required fields, geometry, error handling and serialization. [Profile constants](../../src/contracts/city/profile.js) provide the header, area kinds, ID pattern and area tolerance. The [architecture map](../architecture.md#proposed-contracts) links the proposed contract.

Base revision 0e78445687b980224e479f2992993efa89fc91eb. The Node import and literal constant checks passed. The field table was checked against the TASK-012 Part 1 literals. No generator changes or baseline replay were needed.

Parts 2–4 remain pending, including validation, canonical I/O and the reference fixture. The Auditor can review the field definitions and owner decides subsequent scope.

## Part 2 — Validate terrain

The validator checks the file header, land and water coverage, park links and polygon shapes before another program uses them. Invalid records report their field path and ID where available. The Auditor can review the checks before Parts 3–4 add file I/O and the reference fixture.

Code revision 077f57d3e90ce1e9e8a8d77354a29648e333bbe1. [Validator](../../src/contracts/city/validate.js) uses the existing JSTS reader for validity and polygon-clipping for full-precision overlays. It returns the original input and rejects unsupported JSON values. Shared boundaries are accepted and the partition tolerance is 0.000001 m².

`node --test test/city-validation.test.js test/task005-city-file.test.js` passed 35 tests, including 16 new focused cases. `npm run build` passed with the existing large-chunk warning. No city replay was run because this isolated contract does not change generation. Canonical serialization and the saved fixture remain for Parts 3–4.

## Part 3 — Canonical file I/O

The same terrain records now produce the same UTF-8 bytes even when object keys were inserted in a different order. Reading validates the document and writing protects existing files. The Auditor can check the saved bytes when reviewing the reference fixture.

[Codec](../../src/contracts/city/codec.js) and [Node I/O](../../src/contracts/city/io.mjs) preserve array order, sort keys by JavaScript code-unit order and write one trailing newline. Writes validate first and create files exclusively.

`node --test test/city-codec.test.js test/city-validation.test.js` passed 19 tests. The file test used a fresh Workspace directory. Part 4 still supplies the reference fixture and runs the combined checks.

## Part 4 — Reference terrain

The [map](../terrain.svg) shows the [authored island](../../test/fixtures/city/terrain.city) and two points that distinguish dry ground from river water. The Auditor independently checks the link, island and bytes before owner acceptance.

Candidate 4484ee10f2ad19289b453f9a9eb2c8d71a06aebe. SHA-256 6c38a849e1cb9931f99d04c80b9105db61ccc3d3d7cafec7bab01e8a9f7105ad. Node 22.14.0, fresh local clone with Git core.longpaths enabled for archived browser files. npm ci and node scripts/build/build-mapgenerator.mjs succeeded. The [field guide](../city-format.md#inspect-the-terrain-example) commands passed 3 quick and 22 combined checks. The task's tracked test command discovered 27 files and passed 233 tests with zero skips. Zero archived test files matched under Workspace. npm run build passed with a chunk size warning. git -c core.longpaths=true diff --check passed and status was clean. Baseline replay skipped for isolated contract. The coordinate checks exercise the documented formulas locally.
