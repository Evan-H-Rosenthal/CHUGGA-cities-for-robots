# TASK-001 — Lightweight Organizational Refactor

**Status: In review**
**Approval: Approved 2026-12-26 by owner — “I approve you to implement TASK-001.”**
**Next action: Auditor checks local candidate `946508711f3fd836b2a5355e799e501dd1d05651` against [implementation evidence](../reports/TASK-001.md) and reruns the checker. Owner decides acceptance. No known blockers.**

## Objective

Give checkpoint selection one shared definition so the application and baseline runner agree on what they are generating. Establish the first small boundary from [AUDIT-001](../audits/AUDIT-001.md#proposed-directory-structure). Preserve every existing city and checkpoint.

## Scope and implementation guidance

1. Capture the current selector order, IDs, labels, descriptions, default, experiment choice and effective feature flags for every selectable checkpoint before editing. Include the separate park lab and the early single-generation variants in smoke coverage.
2. Extract the registry and a pure feature resolver from [main.jsx](../../src/main.jsx) into a small JS module under `src/engine/pipeline/`. Preserve the existing flag names and explicit inheritance, including exceptions. Leave React state, lazy loading and rendering in the application. Keep the module importable by Node without browser globals.
3. Use the resolver in the app and [baseline runner](../../scripts/pin-baseline.mjs) for their common checkpoint choices. Keep the translation to worker and semantic options explicit. Preserve the current resolved inputs, stage order and snapshot formats. Test the resolver against independently captured expected flags, including each historical boundary. Keep the expected baseline independent of the code under test.
4. Update the [current map](../architecture.md) and [implementation report](../reports/README.md). Document any remaining duplication with the worker. Keep existing entry points usable.

## Exclusions

No bulk moves, stage rewrites, generation or performance changes, tuning, issue repairs, UI redesign, checkpoint retirement, experiment relocation, vendor edits, Blender development, output migrations or baseline replacement. Defer test-suite reorganization and historical export cleanup. No new dependencies.

## Acceptance and efficient validation

- Run the focused checkpoint tests while iterating. Verify every existing ID, ordered menu text, selected default, inherited features and component choice. Check that the park lab still opens and returns. Run the production build and existing tests once on the final candidate. Smoke-test an early checkpoint, the prior surface checkpoint and the default through street preview in the browser. Check stage invalidation after changing an upstream setting. Record any browser check that could not be completed.
- For a quick generation check, use a clean candidate revision with a unique run name and seed `1622297815`. Compare its manifest inputs and hashes with the matching case in [the pin](../baseline-v1.json). The checker expects all five cases. Reuse this completed case when finishing the suite on the identical revision. Skip a separate trial if the focused tests already pass.
- Before handoff, run the [pinned suite](../baseline.md) once on that clean candidate. Generate each remaining seed in its own process, using the same run folder. Include both full cities, provisional road exports and all 30 output hashes. Use the documented checker against the pin. Record any runner or revision change and investigate unexpected engine changes. A different runner hash is expected if its imports change.
- Accept only matching inputs and outputs, preserved browser behavior and passing tests/build. Existing validation flags must reproduce. On mismatch, isolate the first affected stage, preserve evidence and return for review. Never refresh expected hashes to make a refactor pass.
- Developer links the report and candidate revision here. Auditor checks the diff, independently runs the checker on the saved candidate and verifies checkpoint parity. Regenerate only if evidence is missing, inconsistent or tied to a different revision. Owner decides acceptance.
