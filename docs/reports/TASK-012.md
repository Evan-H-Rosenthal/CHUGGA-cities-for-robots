# TASK-012 — City file foundation

The terrain profile now defines how programs describe land, water and parks in the same coordinate frame. Review the field guide and constants before continuing with validation.

## Part 1

The [field guide](../city-format.md) specifies version 0.1.0, required fields, geometry, error handling and serialization. [Profile constants](../../src/contracts/city/profile.js) provide the header, area kinds, ID pattern and area tolerance. The [architecture map](../architecture.md#proposed-contracts) links the proposed contract.

Base revision 0e78445687b980224e479f2992993efa89fc91eb. The Node import and literal constant checks passed. The field table was checked against the TASK-012 Part 1 literals. No generator changes or baseline replay were needed.

Parts 2–4 remain pending, including validation, canonical I/O and the reference fixture. The Auditor can review the field definitions and owner decides subsequent scope.
