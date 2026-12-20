# AgentBridge Initial Threat Model

**Status:** Phase 1 draft **Date:** 2026-11-27

## Protected Assets

- Source code and repository history
- Prompts, responses, diffs, terminal output, and file contents
- Device identity keys and per-session encryption keys
- Vendor authentication and API credentials
- Approval decisions and policy rules
- Command integrity, ordering, and execution state
- Audit history and device/session revocation state

## Security Invariants

1. The relay never receives content plaintext or decryption keys.
2. The desktop exposes no inbound public port.
3. Only explicitly authorized workspaces are accessible.
4. Risky actions require a local allow decision or an exact, unexpired human
   approval.
5. A command that might have started is never automatically replayed.
6. Revoked devices cannot decrypt future session content.
7. Repository instructions and adapter output are untrusted data.
8. No adapter is allowed to export or reuse vendor credentials.

## Threats and Required Controls

| Threat                           | Risk   | Required control                                                                        | Planned verification                    |
| -------------------------------- | ------ | --------------------------------------------------------------------------------------- | --------------------------------------- |
| Stolen phone                     | High   | Device revocation, short sessions, biometric step-up for high risk, key rotation        | Revocation and old-key decryption tests |
| Stolen access/refresh token      | High   | Short-lived access token, refresh rotation/reuse detection, device binding              | Token replay and rotation tests         |
| Malicious relay                  | High   | E2EE, signed/authenticated envelopes, action-bound approvals, local policy              | Plaintext canary and forged-event tests |
| Network interception             | High   | TLS plus E2EE, authenticated pairing, verification code                                 | MITM/pairing substitution tests         |
| Replay or duplicated events      | High   | Event IDs, monotonic sequence, acknowledgements, idempotency keys                       | Duplicate/reorder chaos tests           |
| Worker crash after side effect   | High   | Lease heartbeat, durable execution state, `needs_review`                                | Kill-worker-mid-command test            |
| Prompt injection in repository   | High   | Treat repo text as untrusted, local policy controls tools, no agent self-approval       | Malicious fixture repository tests      |
| Path traversal or symlink escape | High   | Canonical path checks and workspace allowlist at the worker boundary                    | Traversal/symlink test matrix           |
| Malicious/compromised adapter    | High   | Process isolation, declared capabilities, bounded messages, no direct relay authority   | Capability and malformed-event tests    |
| Secret leakage                   | High   | Local pattern/value redaction, log discipline, ciphertext-only relay                    | Known-secret canary scans               |
| Approval substitution            | High   | Hash exact tool, arguments, workspace, session, and expiry                              | Mutation and stale-approval tests       |
| Lost cancellation                | High   | Terminal-state acknowledgement and forced local kill fallback                           | Cancel race tests                       |
| Browser key extraction           | High   | Non-extractable keys where supported, strict CSP, minimal dependencies, re-pair on loss | Browser security and recovery tests     |
| Malicious PWA dependency         | High   | Lockfile, dependency review/scanning, CSP, signed release assets                        | Supply-chain checks                     |
| Relay metadata leakage           | Medium | Minimize metadata, retention limits, avoid workspace paths/names                        | Schema and retention review             |
| Denial of service/cost abuse     | Medium | Rate limits, quotas, frame limits, backpressure                                         | Load and abuse tests                    |
| Malicious plugin                 | High   | No third-party plugins in MVP; later permissions and process sandbox                    | Post-MVP design gate                    |

## Pairing Threats

- Pairing tokens must be random, single-use, and short-lived.
- QR payloads may contain only relay location, one-time token, and public key
  material.
- Both devices must show a verification value derived from both public keys.
- The user must confirm the values match before trust is stored.
- Pairing failure must leave no partially trusted device.

## Approval Threats

- Display the exact command/tool, normalized target path/host, workspace, risk,
  and reason.
- Bind the decision to a cryptographic action hash and short expiry.
- Treat changed arguments as a new approval.
- Default to deny on timeout, disconnect, malformed request, unknown tool, or
  policy error.
- Never provide “approve everything forever.” Any session-scoped allowance must
  be narrow, visible, and revocable.

## Open Security Questions

- Which browser key-storage fallback provides an acceptable PWA threat model on
  iOS Safari?
- How should local checkpoints behave with dirty worktrees and untracked
  secrets?
- Which Codex approval shapes are stable across the supported version range?
- What process sandbox is practical for future third-party adapters on each OS?
