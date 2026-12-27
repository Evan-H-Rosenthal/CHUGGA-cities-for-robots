# Current city architecture

The default Road Corridor Conflicts checkpoint generates a seeded metric city. Coordinates start at the upper left, with x increasing right and y down. Road station measures distance along the directed source line. Offsets can be asymmetric. Compare roads across versions by location, approaches and geometry because junction numbers can change.

| Boundary | Current owner |
| --- | --- |
| Checkpoint order and inherited features | [Checkpoint registry](../src/engine/pipeline/checkpoints.js) |
| Staged generator arguments for the worker and pinned runner | [Stage settings](../src/engine/pipeline/generation-settings.js) |
| Experiment rendering and separate park lab | [Application entry](../src/main.jsx) |
| Stage controls, defaults, stale results, map and exports | [Staged experiment](../src/LinearGenerationExperiment.jsx), [shared map](../src/MapGeneratorExperiment.jsx) |
| Session lifetime, progress, stage inputs, diagnostics and export messages | [Generation worker](../src/city/linear-generation.worker.js) |
| Seeded tensor field, water, street tracing, blocks and subdivision | [Vendored adapter](../vendor/mapgenerator/src/headless.ts) |
| Stage orchestration and final access | [Semantic pipeline](../src/city/semantics/index.js), [clearance](../src/city/semantics/clearance.js) |
| Overlay precision, indexing and serialization | [Semantic geometry](../src/city/semantics/geometry.js) |

Terrain initializes water, fields and reservations. Streets assigns profiles and resolves the network before parcel extraction. Buildings fits footprints and determines uses, entrances and open spaces. Ground reconciles walking surfaces, crossings and driveways. Furniture adds occupied areas and traffic controls. Clearance evaluates the remaining robot-center surface and destination connectivity. Earlier-stage changes invalidate dependent results. The provisional road export uses dry roadside strips. Final access depends on later stages.

Keep the renderer, physical surfaces, pedestrian connections, robot components and directed vehicle movements independently testable. Candidate turns still need simulation-level validation. For a future Blender consumer, retain metric coordinates and feature provenance across exports.

## Domain references

- [Native engine](probabletrain-mapgenerator.md) and [license audit](third-party-license-audit.md)
- [Network](road-network-refinement.md), [routing](road-routing-refinement.md), [surface](road-surface-integrity.md), [corridors](road-corridor-conflicts.md) and [road export](road-export.md)
- [Plaza design](plaza-furniture-algorithm.md), [activity evaluation](activity-plaza-evaluation.md), [mini-parks](mini-park-algorithms.md) and [vegetation](vegetation.md)
- [Baseline](baseline.md) and [proposed layout](audits/AUDIT-001.md#proposed-directory-structure)

Experiment documents describe their own checkpoints. Check the checkpoint registry for current availability.
