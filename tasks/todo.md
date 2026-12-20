# AgentBridge — 10-Phase Build Checklist

## Operating Rule

- [ ] Work on only one phase at a time.
- [ ] Test and verify the current phase.
- [ ] Report evidence to the user.
- [ ] Wait for explicit user approval before advancing.
- [ ] After Phase 10, stop and wait.

## Phase 1 — Validate Agent Integration and MVP Contract

- [x] Freeze MVP journey, scope, non-goals, and success measures.
- [x] Review candidate agents' official integration surfaces and terms.
- [x] Run agent-control spikes and choose the first adapter.
- [x] Write capability matrix, threat model, and validation notes.
- [x] Pass Phase 1 spike tests and manual demonstration.
- [x] User confirms Phase 1 before Phase 2 begins.

## Phase 2 — Monorepo and Quality Gates

- [x] Create monorepo packages/apps/services.
- [x] Configure TypeScript, format, lint, tests, builds, and CI.
- [x] Add core project, security, and contribution documentation.
- [x] Verify clean setup and all quality gates.
- [x] User confirms Phase 2 before Phase 3 begins.

## Phase 3 — Protocol, State Machine, and Fake Adapter

- [x] Implement versioned runtime-validated event protocol.
- [x] Implement ordering, acknowledgement, replay, and deduplication.
- [x] Implement hardened command lifecycle.
- [x] Implement adapter interface, capabilities, fake adapter, and conformance
      kit.
- [x] Pass protocol/state/conformance tests and demonstration.
- [x] User confirms Phase 3 before Phase 4 begins.

## Phase 4 — Cryptography and Pairing

- [x] Implement device identity and secure storage abstractions.
- [x] Implement QR pairing and verification-code confirmation.
- [x] Implement session encryption, rotation, and revocation.
- [x] Prove tamper/replay/expiry protection and absence of plaintext.
- [x] User confirms Phase 4 before Phase 5 begins.

## Phase 5 — Blind Relay and Reliable Transport

- [x] Implement auth/device/session APIs and PostgreSQL migrations.
- [x] Implement authorization, validation, rate limits, and privacy-safe logs.
- [x] Implement WebSockets, heartbeats, replay, leases, and encrypted storage.
- [x] Pass relay integration, isolation, recovery, and plaintext-canary tests.
- [x] User confirms Phase 5 before Phase 6 begins.

## Phase 6 — macOS Worker and Local Safety

- [x] Implement outbound worker connection and health/reconnect behavior.
- [x] Implement workspace isolation, local policy, and secret redaction.
- [x] Integrate fake adapter, checkpoints, audit, cancellation, and emergency
      stop.
- [x] Prove crash recovery reaches `needs_review` without double execution.
- [x] User confirms Phase 6 before Phase 7 begins.

## Phase 7 — First Real Agent Adapter

- [x] Implement selected adapter using the validated official surface.
- [x] Map events, capabilities, permissions, cancellation, versions, and errors.
- [x] Pass applicable conformance and integration tests.
- [x] Demonstrate a real prompt, stream, approval/rejection, and cancel flow.
- [x] User confirms Phase 7 before Phase 8 begins.

## Phase 8 — Mobile-First PWA

- [x] Build onboarding, login, pairing, and device management.
- [x] Build dashboard, sessions, streaming chat, and command state UI.
- [x] Build permission center, diff/terminal views, cancel, and kill switch.
- [x] Pass responsive, accessibility, reconnect, and browser E2E tests.
- [x] User confirms Phase 8 before Phase 9 begins.

## Phase 9 — Offline Queue, Notifications, and Recovery

- [x] Implement encrypted offline queue, expiry, reorder, and cancellation.
- [x] Enforce idempotency, leases, retry limits, and `needs_review`.
- [x] Implement cache reconciliation, Web Push, and approval expiry/binding.
- [x] Pass chaos tests and prove commands never double-execute.
- [x] User confirms Phase 9 before Phase 10 begins.

## Phase 10 — Hardening, Packaging, Self-Hosting, and Private Alpha

- [x] Complete structured security and performance reviews.
- [x] Package macOS worker and Docker Compose self-hosting.
- [x] Complete setup, operations, threat, privacy, and support docs.
- [ ] Run clean-install, backup/restore, full-suite, and release smoke tests.
- [ ] Run private alpha and record measurable results.
- [x] Deliver final MVP report and stop for the user's command.
