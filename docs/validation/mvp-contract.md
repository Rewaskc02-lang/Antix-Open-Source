# AgentBridge MVP Contract

**Status:** Phase 1 candidate contract **Date:** 2026-11-27

## Product Promise

From a phone browser, a developer can securely control one coding-agent session
running on their own Mac without exposing a public port or giving the relay
access to plaintext code, prompts, responses, diffs, or approvals.

## Primary User Journey

1. Install and start the macOS worker.
2. Authorize one local workspace.
3. Pair a phone browser by scanning a short-lived QR code and confirming a
   matching verification code.
4. Select the workspace and Codex adapter.
5. Send a prompt from the phone.
6. Watch ordered agent events stream live.
7. Approve or reject an exact risky action when requested.
8. Review a read-only diff and terminal output.
9. Cancel the task or activate the emergency stop.
10. Reconnect without losing events or executing a command twice.

## Phase 1 Adapter Decision

Use **Codex app-server** as the first integration target.

Reasons:

- It exposes a documented bidirectional JSON-RPC protocol intended for rich
  product integrations.
- The protocol supports persistent threads, turn streaming, interruption, and
  client-handled command/file/permission approvals.
- The installed Codex CLI completed a live read-only turn and a live
  cancellation spike.
- It is a better fit than scraping a terminal UI or wrapping human-readable
  output.

The adapter must use app-server over local stdio. AgentBridge must not expose
app-server's experimental WebSocket listener to the network.

## Included in the MVP

- One Mac worker and one Codex adapter
- Responsive installable PWA
- Blind relay and PostgreSQL event/command storage
- End-to-end encryption and secure device pairing
- Streaming prompts and responses
- Client-handled approval decisions when Codex requests them
- Read-only diff and terminal output
- Cancel, emergency stop, audit history, and device revocation
- Safe offline queue with expiry, leases, idempotency, and `needs_review`
- Docker Compose self-hosting

## Explicit Non-Goals

- Native mobile applications
- Windows or Linux production worker
- Claude Code, Gemini CLI, or Antigravity production adapters
- Cloud agent execution
- Arbitrary remote shell
- Teams, billing, SSO, marketplace, voice, semantic search, or PR management
- Full feature parity between future adapters
- Automatic replay of any command that might already have started

## Trust Boundaries

- **Phone/PWA:** trusted to hold the paired device key; browser storage remains
  a documented risk.
- **Desktop worker:** trusted with workspace access, plaintext session data,
  local policy, and agent control.
- **Codex app-server:** local child process; receives only the selected
  workspace and configured permissions.
- **Relay:** untrusted for content confidentiality and authorization decisions;
  routes ciphertext and minimal metadata.
- **Repository content:** untrusted input that may contain prompt injection.
- **Adapter output:** untrusted input that must pass schema, size, and state
  validation.

## Measurable MVP Success

- First install-to-prompt flow under 3 minutes for a prepared tester.
- Approval decision round trip under 2 seconds on a normal mobile connection.
- No plaintext content in relay database or logs, verified with canary tests.
- No duplicate execution in network/worker failure tests.
- Reconnect success above 99% in the defined chaos-test sample.
- Emergency stop works from both phone and desktop.

## Phase 1 Exit Criteria

- Live script starts and streams one Codex app-server turn: **passed**.
- Live script interrupts one active Codex turn: **passed**.
- Approval protocol is officially documented and represented in the spike
  harness: **passed with limitation**; no natural live approval occurred during
  the safe validation prompt.
- Adapter capabilities and terms notes documented: **passed**.
- Initial threat model written with a planned control for each high-risk threat:
  **passed**.
- User confirmation to proceed to Phase 2: **pending**.
