# TASK-002 — Shared generation settings

**Status: In review**

**Next action** - Auditor independently checks local candidate `3aa23cc4ac96d6e98c0fbdc3d2c581fdcea8688d`, reruns focused tests and verifies [saved evidence](../reports/TASK-002.md). Owner decides acceptance. No open blockers.

**Approved 2026-12-27** by owner - "I now approve you to implement TASK-002. Go ahead and commit locally."

The app and replay program now share settings. All five cities matched. The Auditor checks the results before the owner decides acceptance.

## In plain English

When you select a checkpoint, you choose a version of the city generator. The app and the program that recreates our reference cities now agree on which features that version includes. Each still has its own instructions for turning those choices into settings the generator uses.

For example, if you change the spacing between streets, we want a test using that same setting to build the same street layout. If one program quietly uses the default spacing, the test can pass while missing a problem you see in the app.

This task would put those instructions in one place. You should see the same controls and cities afterward. We will check a custom configuration as well as the five reference cities, including the two that run all the way through robot access checks.

## Scope

Follow up on the [remaining duplication in TASK-001](../reports/TASK-001.md). Share the translation of resolved checkpoint features and user settings into generator arguments across the [staged browser worker](../../src/city/linear-generation.worker.js) and [baseline runner](../../scripts/pin-baseline.mjs). Cover their common six stages, from terrain through clearance. Keep the runner's existing case selection and defaults.

## Implementation guidance

- Capture expected inputs from the approved pre-change revision before editing. Compare each stage independently so an error in a shared helper cannot make both callers appear correct.
- Add a small, browser-independent module beside the [checkpoint registry](../../src/engine/pipeline/checkpoints.js). Pass in the current settings for each stage. Preserve which settings each stage reads, including changes made between stages. Keep seed order, street spacing adjustments, robot dimensions, park probabilities and amenity choices explicit.
- Preserve the distinction between metric widths in staged generation and the earlier single-run metric option. Keep the live parcel refinement function in the generation session. The saved input record must continue to describe whether that function is enabled.
- Keep worker messages, progress, session reuse and invalidation in the worker. Keep reference selection, file writing and hashing in the runner. Update the [architecture map](../architecture.md) and identify any remaining separate translations in the report.

## Exclusions

No generator algorithm changes, new controls, changes to defaults, new checkpoints, stage extraction, directory migration, historical export cleanup or replacement of the pin. Leave the separate park lab, single-run generator, other benchmark scripts and optional large-park stage behavior intact.

## Acceptance and validation

1. During development, run focused tests for the original staged checkpoint, the surface checkpoint and the default corridor checkpoint. Compare both callers' effective arguments with the captured expectations. Include a custom case with changed street spacing, parking and robot dimensions. Verify that changing a later setting leaves earlier inputs intact. Keep the custom case in tests so the reference suite stays fixed.
2. Run the existing checkpoint tests, full test suite and production build on the final candidate. In the browser, confirm that changing a street setting invalidates streets and later results while retaining terrain. Check the resulting worker inputs against the expected custom settings.
3. Follow the [baseline replay guide](../baseline.md) once on a clean candidate revision. If useful during iteration, run road seed `1622297815` first and reuse it only on the identical revision. All five resolved input sets and all 30 outputs must match [baseline v1](../baseline-v1.json). Explain runner and revision changes. Stop at the first unexpected difference and preserve the evidence.
4. The Developer links the candidate revision, commands, browser evidence and replay folder in the implementation report. The Auditor independently checks the mappings, reruns focused tests and verifies saved outputs against the pin. Repeat generation only where evidence is missing or inconsistent. The owner decides acceptance.
