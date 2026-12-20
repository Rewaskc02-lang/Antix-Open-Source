# Agent Integration Validation Notes

**Validated:** 2026-11-27

**Local environment:** macOS, Node.js 26.8.1

## Decision Summary

Codex app-server is the recommended first adapter. It is the only candidate in
this environment for which we have both a documented product-embedding protocol
and live evidence of start, streamed output, completion, and interruption.

## Local Inventory

| Candidate               | Local version | Installed | Live validation                               |
| ----------------------- | ------------: | --------: | --------------------------------------------- |
| Codex CLI               |       0.149.0 |       Yes | Start, stream, complete, and interrupt passed |
| Claude Code             |       2.1.247 |       Yes | Help/capability inspection only               |
| Gemini CLI              |             — |        No | Official-document review only                 |
| Antigravity CLI (`agy`) |        1.1.27 |       Yes | Help/capability inspection only               |

## Capability Matrix

Legend: **Yes** = documented and appropriate; **Partial** = available with a
limitation; **Unverified** = not established strongly enough for an MVP
commitment.

| Capability                    | Codex app-server                   | Claude Code                                                                            | Gemini CLI                                                              | Antigravity CLI                                               |
| ----------------------------- | ---------------------------------- | -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------- |
| Programmatic session start    | Yes                                | Yes, print/SDK surfaces                                                                | Yes, headless                                                           | Yes, print mode                                               |
| Structured streaming          | Yes, JSON-RPC events               | Yes, stream JSON                                                                       | Yes, stream JSON                                                        | Yes, stream JSON                                              |
| Persistent resume             | Yes, `thread/resume`               | Yes, session resume                                                                    | Yes, `--resume`                                                         | Yes, conversation/continue                                    |
| Explicit cancellation         | Yes, `turn/interrupt`; live tested | Unverified for local embedding                                                         | Process cancellation only in reviewed CLI docs                          | Unverified                                                    |
| Client-handled approvals      | Yes, documented server requests    | Available in higher-level managed/SDK surfaces; local embedding needs a separate spike | CLI policy/approval modes documented; remote decision bridge unverified | Interactive permissions exist; programmatic bridge unverified |
| File/command event detail     | Yes                                | Yes in stream output                                                                   | Yes, `tool_use`/`tool_result`                                           | Likely through stream JSON; schema unverified                 |
| Official rich-client protocol | Yes                                | SDK available, exact local product fit needs validation                                | ACP flag exists; maturity/fit unverified                                | SDK announced, detailed public contract not found             |
| Live Phase 1 evidence         | Strong                             | Limited                                                                                | None locally                                                            | Limited                                                       |

## Codex Live Spike Evidence

Command:

```text
node scripts/spikes/codex-app-server.mjs --cwd "$PWD" --timeout-ms 90000
```

Result:

```json
{
  "initialized": true,
  "threadStarted": true,
  "turnStarted": true,
  "streamedAgentDelta": true,
  "approvalRequested": false,
  "terminalStatus": "completed"
}
```

Cancellation result:

```json
{
  "initialized": true,
  "threadStarted": true,
  "turnStarted": true,
  "streamedAgentDelta": false,
  "approvalRequested": false,
  "terminalStatus": "interrupted"
}
```

The evidence deliberately excludes prompt text, response text, command
arguments, and local credentials.

## Codex Integration Contract for Phase 7

- Spawn `codex app-server --stdio` as a local child process.
- Complete `initialize`/`initialized` before any other request.
- Start or resume a thread, start turns, and normalize notifications into
  AgentBridge events.
- Respond to command/file/permission server requests through the AgentBridge
  local policy and remote approval path.
- Use `turn/interrupt` for cancellation and wait for terminal status
  `interrupted`.
- Default to workspace-restricted access and no network access.
- Pin a supported Codex version range and generate protocol schemas from that
  exact version in CI.
- Fail closed on unknown approval shapes, unknown state transitions, or
  malformed events.

## Important Product Finding

Claude Code and Antigravity now advertise their own remote-control features in
the installed CLIs. This validates demand but weakens “remote control alone” as
a differentiator. AgentBridge should emphasize:

- one client across vendors,
- self-hosted blind relay,
- end-to-end encryption,
- a consistent local policy and audit model,
- offline-safe command lifecycle,
- open adapter protocol.

## Official Sources

- [Codex app-server protocol](https://learn.chatgpt.com/docs/app-server)
- [Codex platform integration choices](https://developers.openai.com/blog/codex-as-a-platform)
- [Codex non-interactive JSONL mode](https://learn.chatgpt.com/docs/non-interactive-mode)
- [Codex human-review guidance](https://developers.openai.com/api/docs/guides/agents/guardrails-approvals)
- [Claude session events and streaming](https://platform.claude.com/docs/en/managed-agents/events-and-streaming)
- [Claude permission policies](https://platform.claude.com/docs/en/managed-agents/permission-policies)
- [Gemini CLI headless mode](https://github.com/google-gemini/gemini-cli/blob/main/docs/cli/headless.md)
- [Gemini CLI configuration and resume flags](https://github.com/google-gemini/gemini-cli/blob/main/docs/reference/configuration.md)
- [Google Antigravity overview](https://codelabs.developers.google.com/getting-started-google-antigravity)
