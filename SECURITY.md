# Security Policy

## Supported Versions

AgentBridge is pre-release software. Only the current `main` branch is supported
during development.

## Reporting a Vulnerability

Do not open a public issue for a suspected vulnerability. Until a private
security mailbox is published, contact the repository owner privately and
include:

- affected component and version or commit,
- reproduction steps,
- expected and observed security impact,
- whether secrets or real user data were involved,
- any safe mitigation you already tested.

Do not access data that is not yours, disrupt services, publish credentials, or
continue testing after confirming the issue. A proper private reporting channel
must be configured before the project invites outside testers.

## Security Baseline

- End-to-end encryption for user-generated session content
- Outbound-only desktop networking
- Local workspace and policy enforcement
- Exact, expiring approvals for risky actions
- Idempotent commands and safe interrupted-state recovery
- Secret scanning, dependency review, and privacy-safe logging

See [`docs/security/threat-model.md`](docs/security/threat-model.md) for the
current threat model.
