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
