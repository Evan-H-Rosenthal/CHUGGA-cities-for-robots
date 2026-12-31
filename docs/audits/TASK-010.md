# TASK-010 — Candidate review

The eight corners the owner flagged now have their lights. Elsewhere, 26 walking directions that used to have a light lost it. Ready for a visual trial on the optional checkpoint. Hold acceptance. Owner decides how to handle the failed coverage requirement.

Reviewed a9bdc64 through 88c31430250dc308cdecfb94a906449b0e49a778 at 520f547424d37e3d3cb2c788e12c941cd6cb07e0. Handoff changed documentation only. See [Developer results and local commands](../reports/TASK-010.md). Preserve the local part5-20261226 folder. Use copies for the helpers because they write fixed filenames.

## Evidence and findings

Reran node --test test/signal-plan.test.js (37 passed). Read saved seed42.json and seed42-audit.json with Node, 1000 × 750 m, final layout. Flatten each post's pedestrianHeads by crossingId, endIndex and targetEndIndex, inferring the opposite index for historical pairs. Compared sets and the saved audit's incoming lane keys. Verified 116 additions, 26 losses, identical missing vehicle set, 16 three-display supports and 30 to 399 two-display supports. No duplicate keys in the saved count. The focus table uses geographic junction coordinates for pedestrians. Its vehicleMissing filter compares a numeric ID to the audit's numeric junction field.

- **Blocking:** 19 lanes on 13 approaches remain missing. At junction 10 inspect approach 10.3, its boundary and available far curb. A failed range sample does not establish that placement is impossible.
- **Blocking:** 28 ordinary directions missing at 24 locations. Start with 36:1:0. Compare the prior base against current landing, housing, ground, bypass and occupied space in placement order. The [search](../../src/engine/roads/pedestrian-signal-layout.js) commits early and the [installer](../../src/engine/furnishings/furniture.js) combines multiple checks into one failure. Cause remains unproven. Preserve physical checks.
- **Open evidence:** Available robot area increased 769.72 square meters but components increased from 79 to 81. Locate splits before claiming unchanged routes. Recorded destination flags agree. Two vehicle sightline advisories persist. Verify housing center versus outer projection before 3D use. The current code places the display reference at the outer projection.

Used Developer logs for build, full suite and historical pin. Five optional cities, interactive browser inspection and independent new generation skipped. No generator edits. No additional passes requested.
