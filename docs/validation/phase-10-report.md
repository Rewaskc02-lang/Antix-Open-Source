# Phase 10 Release Report

Date: 2026-11-28

## Outcome

All automatable Phase 10 engineering work is complete on the private-alpha
branch. Antix has a release bundle, security review, performance checks,
self-hosting configuration, backup/restore and rollback guidance, an unsigned
macOS developer bundle, and operator/tester documentation.

This is not a public-release approval. Docker is unavailable on the build Mac,
and no real tester was enrolled during this coding session. The clean-machine
deployment, backup restore, independent review, Apple signing/notarization, and
private-alpha measurements remain human/external gates.

## Automated release evidence

- Full formatting, linting, type checking, tests, and all 8 package builds
  passed.
- 164 automated tests passed; 5 environment-only integration tests were skipped.
- 4 mobile Chromium/WebKit flow and accessibility tests passed.
- The dependency audit reported no known vulnerabilities.
- The unsigned macOS worker developer archive was created with a SHA-256
  checksum; generated artifacts remain excluded from source control.
- Plaintext canary, replay, authorization, workspace escape, stale approval,
  double-execution, and crash-recovery tests remain in the suite.
- Performance checks cover 5,000-event replay, a 100-contender lease race, and a
  2 MiB locally redacted terminal stream.
- Release-gate tests require deployment, backup, rollback, privacy, security,
  packaging, and alpha documents.

## Known limitations and blockers

- The generated macOS archive is unsigned and contains the worker runtime
  library, not a polished notarized app wrapper.
- The Compose file is statically tested but must be built and exercised on a
  clean Docker host.
- Backup and restore scripts require a real PostgreSQL restore drill.
- Production passkey/email identity delivery and real push subscriptions need
  deployment-specific configuration.
- Codex support remains pinned to the documented `0.149.x` range.
- Public release requires independent security, legal/branding, and real
  assistive-technology review.
- Alpha success metrics must come from real consenting testers and are never
  fabricated.

## Recommended post-MVP backlog

1. Signed/notarized macOS app wrapper and signature-verified updater.
2. Automated clean-host Compose smoke and backup/restore CI environment.
3. Production identity provider and Web Push subscription service.
4. Structured privacy-safe metrics and alerting.
5. Adapter version upgrades plus additional agent adapters after terms review.
6. Independent security assessment and accessibility testing.
