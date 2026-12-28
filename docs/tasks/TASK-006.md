# TASK-006 — Organizational refactor

**Status: In review**

**Owner approval 2026-12-28** - "I now approve you to implement TASK-006."

**Next action** - Auditor independently checks the [implementation report](../reports/TASK-006.md), local candidate `bd74c59f066782681e71e3f6bf2e349e40e62243`, paths and saved results. No blockers. Owner decides acceptance and the next priority.

## In plain English

Someone investigating a blocked sidewalk should be able to find the sidewalk rules, nearby furniture, robot checks and examples by browsing the folders. Today 60 files share one folder, and the names of some useful tools make sense only if you remember which task created them.

Group files by what they do. Move one group at a time and check that the app can still find it. A developer should be able to follow a street from generation to display and export. A user opening an older checkpoint should get the same city as before.

## Scope and destinations

Start with the [current map](../architecture.md) and [proposed layout](../audits/AUDIT-001.md#proposed-directory-structure). Inventory the whole first-party tree. Organize every group below whose consumers can be verified. Record specific reasons and follow-up checks for deferred groups. Create folders as files move.

| Destination | Responsibility |
| --- | --- |
| src/engine/pipeline/stages | Stage entry points and orchestration alongside the existing checkpoint, settings and dependency modules |
| src/engine/geometry | Shared semantic geometry, precision and spatial queries. Keep helpers with different coordinate conventions distinct. |
| src/engine/roads, parcels, pedestrian | Street topology, profiles and traffic. Blocks, uses, footprints and doors. Walking links, crossings, bridges and access. |
| src/engine/parks, plazas, furnishings, validation | Group planners by domain, keep historical variants identifiable, and separate shared placement rules and cross-domain checks. |
| src/app, viewer, workers | React controls and experiments, rendering and overlays, worker messages and session management respectively. Keep the application bootstrap discoverable. |
| src/exporters, contracts | Group public exports by domain. Give the standalone [city example](../TASK-005.md) a descriptive home and preserve its experimental scope. |
| experiments/ | Earlier street, agent, urban and park studies after checking active imports. Keep shared helpers accessible to current consumers. |
| scripts/ and test/ | Group build, benchmark, audit and [local replay](../TASK-004.md) commands by purpose. Group tests and fixtures by domain or test scope. Replace task-number-only tool names with descriptive names. |
| docs/ | Update the architecture map and current guides. Preserve task IDs, historical reports, decisions and revision-specific evidence. Keep existing domain guides where useful. |

## How to move safely

1. Record the clean starting revision and map imports, dynamic loads, worker URLs, raw documentation imports, build entries, test discovery, scripts and documented commands. Check who consumes each geometry helper. Verify worker and lab entry points before classifying code as historical.
2. Work in small reversible batches. Start with roads and the other semantic domains, then stages, callers, tools and experiments. Keep moves recognizable in Git. Separate path updates from any necessary compatibility code. Preserve public entry points and documented commands with thin forwarding modules where needed. Avoid a duplicate implementation or a forwarding file for every internal import.
3. Preserve checkpoint IDs and order, stage reuse and invalidation, random draw order, geometry precision, metric conventions, directed connections, file schemas and seed order. Leave generator algorithms, UI behavior, settings, dependencies, vendor sources and notices, prior exports and pins intact. Defer optimization, feature development, historical deletion and speculative abstractions.
4. If a move needs a behavior change or an unresolved consumer prevents verification, document the affected paths and continue independent moves. Seek owner approval for scope changes. Coordinate with the Auditor before concurrent work on affected paths.

## Acceptance and verification

- The main semantic directory is split into discoverable domains. The [architecture map](../architecture.md) links each stage and domain to its implementation, nearest test and relevant command. Include a short old-to-new directory guide and any deferred areas. Demonstrate how to find a corridor repair, building entrance, bench placement, robot check and city reader from the map.
- After each batch run the affected tests and exercise moved entry points. Check case-sensitive paths, worker loading and fixture resolution. Compare the discovered test inventory with the parent so a moved suite cannot silently disappear. Use fresh local output folders under Exports.
- On the final candidate run the full suite and production build. Check all 13 menu versions using the [TASK-003 cases](../reports/TASK-003.md#menu-cases). Smoke-test the early generator, staged previews, stale controls, park lab and representative exports in the production preview. Exercise the four [local experiments](../TASK-004.md) and [city round trip](../TASK-005.md) using the documented commands. Verify existing external command paths still work.
- Run the [pinned comparison](../baseline.md) once on the clean final candidate. Require five matching input sets and all 30 outputs. Explain any changed runner or bundle hash. Preserve the first mismatch and stop for investigation. Keep the pin fixed.
- Developer records the candidate revision, move summary, deferred paths, commands, results and evidence in the implementation report. Auditor checks the diff, links, consumer paths, representative entry points and saved hashes independently. Owner decides acceptance and resumption of feature work.
