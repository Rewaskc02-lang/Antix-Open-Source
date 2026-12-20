# Codex Adapter

## Supported integration

AgentBridge uses the documented Codex app-server JSON-RPC interface over local
standard input/output. Phase 7 supports `codex-cli >=0.149.0 and <0.150.0`.
Other versions fail before the initialization handshake because generated
app-server schemas are version-specific.

Official references:

- [Codex app-server protocol](https://developers.openai.com/codex/app-server)
- [Codex integration choices](https://developers.openai.com/blog/codex-as-a-platform)
- [Human review guidance](https://developers.openai.com/api/docs/guides/agents/guardrails-approvals)

The implementation follows the documented sequence: `initialize`, `initialized`,
`thread/start`, `turn/start`, streamed notifications, approval responses, and
`turn/interrupt` cancellation. It stays on the stable protocol surface and does
not enable experimental APIs.

## Local setup

1. Install Codex CLI `0.149.x` using OpenAI's supported installation method.
2. Sign in through the Codex CLI or desktop application as the local user.
3. Confirm `codex --version` prints a supported version.
4. Run `pnpm demo:codex` from an allowlisted workspace.

AgentBridge starts the user's installed `codex app-server --stdio` process. It
does not read, copy, store, log, or relay Codex authentication credentials.
Model and account availability still depend on the user's OpenAI account and
workspace.

## Capability report

| Capability      | Phase 7 support            | Notes                                                                                             |
| --------------- | -------------------------- | ------------------------------------------------------------------------------------------------- |
| Streaming       | Supported                  | Agent message deltas are ordered AgentBridge events.                                              |
| Approvals       | Supported                  | Command, file, and network permission requests are action-bound and expire after five minutes.    |
| File changes    | Supported                  | Completed file-change items map to created, modified, or deleted events.                          |
| Terminal output | Supported                  | Streaming deltas and final aggregated output are both handled without duplication.                |
| Cancellation    | Supported                  | Uses `turn/interrupt` and waits for terminal `interrupted` status.                                |
| Resume          | Not exposed in MVP adapter | App-server supports it, but the shared AgentBridge adapter interface does not yet promise resume. |

## Safety behavior

- Turns use `workspaceWrite` with only the selected workspace as a writable root
  and network disabled.
- File approval requests that propose an extra root outside the workspace fail
  closed.
- Network permission requests pass through the AgentBridge approval event, but
  the desktop worker's default local policy denies them.
- Unknown versions, malformed messages, oversized frames, excess queued
  messages, expired approvals, and excessive cumulative output fail safely.
- App-server error details and standard error output are not forwarded, so they
  cannot accidentally expose credentials or machine details.

The default approval policy is `on-request`. The `untrusted` policy exists only
as an explicit option and is used by the harmless approval demonstration.
