# Phase 7 Validation Report

Date: 2026-11-28

## Outcome

Phase 7 is complete on `feature/phase-7-codex-adapter`. AgentBridge now has a
real Codex adapter built on the documented local app-server protocol. Phase 8
has not started.

## Delivered

- Pinned compatibility for `codex-cli >=0.149.0 and <0.150.0`, with unknown
  versions rejected before initialization.
- Local JSON-RPC transport for `codex app-server --stdio` without a shell.
- Stable initialization, thread, turn, streaming, approval, interruption, and
  terminal-state handling.
- Normalized assistant messages, terminal output, file changes, approvals,
  completion, failure, and cancellation events.
- Workspace-only write access, network disabled by default, action-bound
  expiring approvals, bounded frames and queues, and safe error messages.
- Conformance coverage plus opt-in tests against the installed, locally
  signed-in Codex CLI.

## Automated evidence

| Check                                           | Result                                     |
| ----------------------------------------------- | ------------------------------------------ |
| Full `pnpm check` quality gate                  | PASS                                       |
| Root and workspace tests                        | 134 passed, 5 intentionally skipped        |
| Codex adapter deterministic tests               | 16 passed, 2 live tests skipped by default |
| Codex adapter live suite                        | 18 passed, including both live tests       |
| Codex adapter statement coverage                | 83.44%                                     |
| Codex adapter branch coverage                   | 75.82%                                     |
| Codex adapter function coverage                 | 87.50%                                     |
| Codex adapter line coverage                     | 85.61%                                     |
| Unsupported-version and malformed-output guards | PASS                                       |
| High-severity dependency audit                  | No known vulnerabilities                   |
| Package builds                                  | 8 passed                                   |

## Real-flow demonstrations

- A real content-free prompt produced ordered streamed output and completed.
- A real longer response was interrupted after its first assistant delta and
  ended as `session.cancelled`.
- A harmless local command requested approval, was approved, produced normalized
  terminal output, and completed.
- A network command requested approval, was rejected, and received no network
  permission.

The demonstrations report event types and counts only; prompt content, response
content, command arguments, credentials, and standard error are not logged.

## Known limits

- Phase 7 deliberately supports only Codex CLI `0.149.x`; a new supported range
  requires schema review and another validation run.
- Resume exists in the upstream protocol but is not yet part of AgentBridge's
  shared adapter contract.
- Authentication remains owned by the user's local Codex installation. The
  adapter does not copy or relay credentials.
- Network remains denied by the desktop worker's default local policy.

## Sign-off

Engineering verification is complete. The checklist's user-confirmation item
remains open until the user explicitly approves moving to Phase 8.
