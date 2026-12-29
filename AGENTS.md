# CHUGGA shared working agreement

Start each thread here. The Developer and Auditor share Git history and may share a working tree. Read the relevant [task](docs/tasks/), its linked evidence and any [implementation report](docs/reports/) before acting. Check `git status -sb` and `git rev-parse HEAD`. Compare revisions before relying on another thread's results. The old HANDOFF.md is a historical snapshot.

## Roles and approval

- The owner sets priorities, approves scope and accepts results. Only an explicit owner instruction approving a named task authorizes its implementation. A request to draft, review or estimate a task leaves it Proposed.
- The Auditor investigates, reproduces, proposes tasks and independently checks the Developer's results. Record evidence, severity, uncertainty and a minimal reproduction. Keep generator edits out of an independent review unless the owner explicitly assigns them.
- The Developer implements the approved scope, adds focused tests where needed, verifies outputs and writes the implementation report. Escalate material changes in behavior, scope or reference data to the owner before proceeding.
- The task file is the shared status record. Use **Proposed → Approved → In progress → In review → Accepted**. Record approval in the task with the owner's instruction and date or a link to it before starting. Only the owner can grant approval or acceptance. Record blockers and the next action in the same file. Return failed reviews to In progress within approved scope.
- Before handing off, update the task status and link the report or findings. Record the exact code revision under review, remaining questions and who acts next. If a change is local only, say so. For separate checkouts share a committed revision. Never infer approval from the other thread's summary.

## Working together

Coordinate ownership through the task. Avoid concurrent edits to the same files. Use a separate worktree for independent generation if the shared checkout is changing. Preserve other work, prior checkpoints, upstream notices and original exports. Stage only intended paths. Commit and push when authorized by the owner. Use fresh output folders under `Workspace/` and keep bulk artifacts out of source commits.

Keep seed order, feature inheritance, metric units, geometry precision and downstream invalidation explicit. Distinguish visible pavement, walking surfaces, robot clearance and directed lanes. Follow [architecture](docs/architecture.md) for code ownership.

## Evidence and handoff

- Start every task, implementation report and independent review with a short plain-English explanation for readers of any skill level. Explain the practical problem, what would change or changed, how readers can tell it worked and what decision remains. Define essential technical terms as you go.

- Documentation-only changes need a link and Git scope check. For code, run relevant tests and build affected entry points. For changes to generation, defaults, stage wiring, geometry or exported meaning, follow [baseline replay](docs/baseline.md) on a clean candidate. Use a focused case while iterating and the complete pinned suite before accepting a behavior-preserving pipeline change.
- Report settings, revision, commands, results and any skipped checks. A partial run is partial evidence. Explain the first difference and preserve failing inputs. Intentional behavior changes require explicit owner approval of expected differences. Preserve prior pins and obtain separate approval before replacing a reference.
- Use Markdown and relative links. Keep one task per file in [tasks](docs/tasks/), one short outcome per implemented task in [reports](docs/reports/), and independent findings in [audits](docs/audits/). Use the task ID in related filenames. Keep [known issues](docs/issues.md) as a short index. Record consequential design choices in [decisions](docs/decisions/). Update the architecture map when ownership changes. Link existing evidence instead of copying it.
- Use the next unused ID in each series. Create records only when there is something to record. Keep proposals distinct from the current architecture. Git history tracks revisions.

## Starting points

- [TASK-002 — Shared generation settings](docs/tasks/TASK-002.md)

- [TASK-001 — Lightweight Organizational Refactor](docs/tasks/TASK-001.md)
- [Initial audit and proposed layout](docs/audits/AUDIT-001.md)
- [Shared workflow decision](docs/decisions/ADR-001.md)
