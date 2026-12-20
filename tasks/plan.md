# Implementation Plan: AgentBridge

## Goal

Build AgentBridge as a secure, open-source remote control for coding agents. The
first usable release will connect one macOS desktop worker, one supported coding
agent, and one mobile-friendly PWA through an end-to-end encrypted relay. Users
will be able to pair devices, send prompts, watch streamed progress, approve or
reject risky actions, review diffs, cancel work, and recover safely from
disconnections.

## Delivery Rule

Work is divided into exactly 10 phases. Only one phase is implemented at a time.
At the end of every phase:

1. Run the phase's automated tests and quality checks.
2. Perform the listed manual demonstration.
3. Compare results with the acceptance criteria.
4. Report evidence, failures, and remaining risks to the user.
5. Stop and wait for the user's explicit command before starting the next phase.

After Phase 10, stop and wait for the user's command. Do not automatically begin
later product work.

## MVP Scope

### Included

- macOS desktop worker
- One coding-agent adapter, selected by validation evidence
- Responsive PWA for phone and desktop browsers
- Blind relay with PostgreSQL
- End-to-end encrypted prompts, responses, approvals, diffs, and terminal events
- QR pairing with verification code and device revocation
- Live prompting and streaming
- Local allow/ask/deny policy decisions
- Approval/rejection, cancellation, kill switch, and audit trail
- Read-only diff and terminal views
- Offline queue with leases, expiry, idempotency, and `needs_review`
- Docker Compose self-hosting and private-alpha documentation

### Deferred Until After Phase 10

- Native iOS and Android apps
- Windows and Linux production workers
- Cloud agent execution
- Multiple production agent adapters
- Teams, SSO, billing, marketplace, voice, semantic search, and PR management
- LAN/P2P mode and public production launch

## Architecture Decisions

- Use TypeScript in a pnpm/Turborepo monorepo so protocol contracts can be
  shared.
- Use a Fastify relay, PostgreSQL, and a Postgres-backed queue first; do not add
  Redis until measurement proves it is needed.
- Keep the relay blind: it stores ciphertext and minimal routing metadata only.
- Use audited cryptographic libraries and standard primitives; never design
  custom cryptography.
- Make all desktop connections outbound-only and expose no remote shell.
- Use a fake adapter before the real adapter so the whole system is testable
  without vendor dependencies.
- Select the first real agent only after official-interface and terms
  validation.
- Evaluate risky actions locally on the desktop worker; the relay cannot
  override local policy.
- Treat interrupted commands as uncertain and move them to `needs_review`; never
  silently replay them.
- Use capability declarations so the UI shows only features an adapter truly
  supports.

## Phase 1 — Validate the Agent Integration and Freeze the MVP Contract

**Purpose:** Prove the central technical assumption before investing in
infrastructure.

**Tasks:**

- Document the MVP user journey, non-goals, trust boundaries, and measurable
  success criteria.
- Check current official SDKs, documented protocols, structured CLI modes, and
  terms for candidate agents.
- Build disposable spikes for the strongest candidates covering detection,
  session start, structured streaming, permission interception, cancellation,
  and resume where supported.
- Select the first adapter using a written scorecard; record unsupported
  capabilities honestly.
- Draft the threat model for stolen devices/tokens, malicious relay, replay,
  prompt injection, malicious repositories, and compromised adapters.
- Record a short user-validation script and feedback template for developer
  interviews; interviews themselves require the user's coordination.

**Acceptance criteria:**

- One officially supported integration path can start a session, receive
  structured output, and cancel it from a script.
- Permission handling is either demonstrated or explicitly marked unsupported
  with an MVP-safe alternative.
- Terms/usage notes and the adapter capability matrix are written.
- MVP scope and threat model are reviewed and contain no unresolved blocker.

**Verification:**

- Run repeatable spike tests against the pinned agent version.
- Demonstrate one scripted prompt, streamed response, and cancellation.
- Review the threat checklist and verify every high-risk item has a planned
  control.

**Checkpoint:** Report the chosen agent, evidence, limitations, and scope. Stop
for user confirmation.

## Phase 2 — Establish the Monorepo and Quality Gates

**Purpose:** Create a reliable development foundation that keeps every later
phase buildable.

**Tasks:**

- Create the pnpm/Turborepo structure for the relay, web app, desktop worker,
  and shared packages.
- Configure strict TypeScript, formatting, linting, unit testing, build
  pipelines, and commit checks.
- Add CI for formatting, lint, type-check, unit tests, and builds.
- Add README, Apache-2.0 license, security policy, contribution guide,
  architecture overview, and environment examples without secrets.
- Add dependency/security scanning and establish a lockfile update policy.

**Acceptance criteria:**

- A clean checkout installs and runs all quality commands through documented
  steps.
- Every workspace builds and has at least one smoke test.
- CI blocks formatting, type, test, or build failures.
- No secret or machine-specific path is committed.

**Verification:**

- Run install, format check, lint, type-check, unit tests, and full build
  locally.
- Run the CI workflow or validate it with an equivalent local runner.
- Follow the README setup from a clean temporary checkout.

**Checkpoint:** Show a green quality report and repository map. Stop for user
confirmation.

## Phase 3 — Build the Protocol, State Machine, and Fake Adapter

**Purpose:** Define stable contracts and make the product testable without a
real agent.

**Tasks:**

- Implement runtime-validated, versioned event envelopes and payload types.
- Implement sequence tracking, acknowledgements, replay requests, deduplication,
  and protocol-version errors.
- Implement the command lifecycle and legal transition table, including expiry,
  lease, and `needs_review`.
- Define the agent adapter interface and capability registry.
- Build a deterministic fake adapter that streams messages, requests approval,
  reports file changes, fails, and cancels on demand.
- Publish an adapter conformance test kit.

**Acceptance criteria:**

- Invalid envelopes and illegal state transitions are rejected.
- Duplicate events are harmless and sequence gaps are detectable/recoverable.
- Fake adapter behavior is repeatable and covers all MVP event types.
- Capability declarations control which operations consumers may invoke.

**Verification:**

- Unit and property-style tests for schemas, ordering, deduplication, and state
  transitions.
- Run the full conformance suite against the fake adapter.
- Demonstrate a fake session from start through approval to completion and
  cancellation.

**Checkpoint:** Present protocol and state-machine evidence. Stop for user
confirmation.

## Phase 4 — Implement Cryptography and Secure Device Pairing

**Purpose:** Establish end-to-end security before sensitive product data exists.

**Tasks:**

- Implement device identity generation using audited cryptographic primitives.
- Add secure key-storage abstractions for macOS and supported browser
  capabilities.
- Implement short-lived pairing tokens, QR payloads, key agreement, and matching
  verification codes.
- Implement per-session encryption, authenticated envelopes, key wrapping,
  rotation, and device revocation.
- Ensure logs, errors, fixtures, and telemetry cannot expose plaintext or secret
  key material.
- Document recovery limitations for cleared browser storage and lost devices.

**Acceptance criteria:**

- Paired devices encrypt/decrypt valid payloads and reject tampering, wrong
  keys, replays, and expired pairing tokens.
- Revoked devices cannot receive new session keys or decrypt future messages.
- Private keys never leave their secure storage boundary through application
  APIs.
- Relay-facing fixtures contain ciphertext only.

**Verification:**

- Round-trip, tamper, replay, expiry, rotation, and revocation tests.
- Automated scan of logs and relay fixtures for known plaintext canaries.
- Manual QR pairing and verification-code demonstration between two test
  clients.

**Checkpoint:** Provide the security test report and any browser limitations.
Stop for user confirmation.

## Phase 5 — Build the Blind Relay, Database, and Reliable Transport

**Purpose:** Route encrypted data reliably without giving the server access to
its contents.

**Tasks:**

- Implement authentication/session basics, device registry, pairing endpoints,
  and revocation.
- Add PostgreSQL migrations for users, devices, sessions, encrypted events,
  commands, approvals, and audit metadata.
- Enforce ownership checks, row-level security where applicable, input
  validation, rate limits, and maximum frame sizes.
- Implement authenticated WebSockets with heartbeat, acknowledgement,
  replay-after-sequence, and reconnect behavior.
- Implement encrypted event storage and command leases using PostgreSQL.
- Add health/readiness endpoints and privacy-safe structured logs.

**Acceptance criteria:**

- Two authorized test clients exchange and replay encrypted events in order.
- Cross-user access and revoked-device access fail.
- Relay database and logs contain no prompt, response, diff, terminal, or
  approval plaintext.
- Connection loss and duplicate delivery do not lose or duplicate logical
  events.

**Verification:**

- Database migration, API integration, authorization, rate-limit, and WebSocket
  tests.
- Disconnect/reconnect tests with delayed, duplicated, and reordered frames.
- Automated plaintext-canary scan across the relay database and logs.

**Checkpoint:** Demonstrate encrypted client-to-client relay and replay. Stop
for user confirmation.

## Phase 6 — Build the macOS Desktop Worker and Local Safety Controls

**Purpose:** Safely execute commands beside the user's code without exposing the
machine publicly.

**Tasks:**

- Implement outbound relay connection, reconnect, heartbeat, device identity,
  and worker health.
- Add explicit workspace allowlisting and canonical-path checks that block path
  escapes.
- Integrate the fake adapter through the adapter manager.
- Implement local secret redaction, privacy-safe logs, and a starter
  allow/ask/deny policy engine.
- Add checkpoint creation before a turn, local audit records, cancellation, and
  a local emergency stop.
- Implement lease renewal and crash recovery to `needs_review`.

**Acceptance criteria:**

- The worker executes fake sessions only inside an authorized workspace.
- Reads outside the workspace, destructive patterns, and disallowed network
  actions are denied or require approval as configured.
- Known secrets are redacted before encryption and transmission.
- Killing the worker mid-command never triggers automatic duplicate execution.

**Verification:**

- Unit tests for policy precedence, path traversal/symlinks, redaction, lease
  recovery, and kill switch.
- Integration test from relay command to fake adapter events and back.
- Manual crash-mid-command demonstration resulting in `needs_review`.

**Checkpoint:** Show workspace isolation, redaction, and safe recovery evidence.
Stop for user confirmation.

## Phase 7 — Integrate the First Real Coding Agent

**Purpose:** Replace the fake execution path with one evidence-backed production
adapter.

**Tasks:**

- Implement the selected adapter using only the validated official surface.
- Map native events into the shared protocol and report capability limitations
  accurately.
- Bridge permission requests to the local policy engine and remote approval flow
  when supported.
- Implement cancellation, error normalization, version detection, and
  supported-version checks.
- Add bounded output handling and defend against malformed or adversarial agent
  output.
- Pin/test supported versions and document setup and authentication without
  storing vendor credentials.

**Acceptance criteria:**

- A real session starts in an allowed workspace, streams ordered events, and
  terminates cleanly.
- Approval decisions are action-bound and expire, or the documented safe
  fallback is enforced.
- Cancel works within the documented limit and unsupported versions fail
  clearly.
- The adapter passes all applicable conformance tests without overstating
  capabilities.

**Verification:**

- Conformance and integration tests against the pinned agent version.
- Manual prompt, tool request, approval/rejection, error, and cancellation
  demonstrations.
- Regression check that the fake adapter still supports deterministic end-to-end
  tests.

**Checkpoint:** Demonstrate the real agent and publish its capability report.
Stop for user confirmation.

## Phase 8 — Build the Mobile-First PWA Control Surface

**Purpose:** Deliver the core remote-control experience in a phone browser.

**Tasks:**

- Build onboarding, login, QR pairing, verification, and device management.
- Build dashboard, workspace/agent selection, session creation, and streaming
  chat.
- Build the permission center with plain-language risk summaries and allow/deny
  actions.
- Add read-only diff and terminal views, command status, cancellation, and kill
  switch.
- Add local encrypted/cache-safe state handling, reconnect indicators, and
  capability-aware controls.
- Meet keyboard, screen-reader, touch-target, contrast, responsive-layout, and
  reduced-motion requirements.

**Acceptance criteria:**

- A phone browser can pair, create a session, send a prompt, stream output,
  decide an approval, inspect a diff, cancel, and kill a session.
- Unsupported adapter controls are hidden or disabled with an explanation.
- Refresh/reconnect resumes from the last acknowledged event without duplicate
  rendering.
- Core flows work on narrow screens and pass the agreed accessibility checks.

**Verification:**

- Component and Playwright end-to-end tests for all core flows using the fake
  adapter.
- Browser tests on current mobile Safari and Chrome-sized viewports.
- Manual one-handed phone walkthrough and basic screen-reader/keyboard audit.

**Checkpoint:** Demonstrate the complete phone-to-fake-agent flow. Stop for user
confirmation.

## Phase 9 — Add Offline Queueing, Notifications, and End-to-End Recovery

**Purpose:** Make the system dependable across sleeping computers and unstable
mobile networks.

**Tasks:**

- Implement encrypted offline command submission, inspection, cancellation,
  reordering, and expiry.
- Enforce idempotency keys, lease ownership, capped retry rules, and
  `needs_review` for uncertain execution.
- Add local client cache and reconciliation using acknowledged sequence numbers.
- Add Web Push for approval-needed, completion, and error events with quiet
  hours and batching basics.
- Bind approval decisions to exact action hashes and expiration times.
- Add end-to-end kill switch propagation and device/session revocation behavior.

**Acceptance criteria:**

- Commands queued while the worker is offline execute once after reconnection if
  they never started.
- Started-but-interrupted commands never auto-run again and visibly require
  review.
- Expired commands and approvals cannot execute.
- Notifications reveal no sensitive content and open the correct encrypted
  session context.

**Verification:**

- Chaos tests for network drops, duplicated/reordered messages, relay restarts,
  worker crashes, and stale approvals.
- Automated assertion that every test command executes no more than once.
- Manual offline queue, reconnect, notification, expiry, and kill-switch
  demonstration.

**Checkpoint:** Present the recovery/chaos report and prove no double execution.
Stop for user confirmation.

## Phase 10 — Harden, Package, Self-Host, and Run a Private Alpha

**Purpose:** Turn the integrated MVP into a secure, documented private-alpha
release.

**Tasks:**

- Run a structured security review covering authentication, authorization,
  crypto usage, replay, prompt injection, path escape, dependencies, and logs.
- Add load/performance checks for event streaming, relay concurrency, long
  terminal output, and large diffs.
- Package the macOS worker with a signed-update plan; clearly label any unsigned
  alpha artifact.
- Provide Docker Compose for relay plus PostgreSQL, migrations, backup/restore,
  health checks, and upgrade guidance.
- Finish setup, self-hosting, troubleshooting, threat-model, privacy, adapter,
  and responsible-disclosure documentation.
- Run a small private alpha and record setup time, task success, reconnect
  failures, and user feedback.

**Acceptance criteria:**

- A new tester can self-host, install, pair, and send a first prompt using only
  the documentation.
- All critical/high security findings are resolved; accepted lower risks are
  documented.
- Full tests, builds, security checks, backup/restore, and release smoke tests
  pass.
- MVP definition of done is met and measured results are recorded.

**Verification:**

- Full unit, integration, contract, browser E2E, chaos, security, accessibility,
  and build suites.
- Clean-machine installation and Docker Compose deployment test.
- Backup/restore drill and plaintext-canary scan of storage/logs.
- Private-alpha walkthrough from phone prompt through approval, diff,
  completion, and emergency stop.

**Checkpoint:** Deliver the release report, known limitations, and recommended
post-MVP backlog. Stop and wait for the user's command.

## Project-Wide Definition of Done

Every implementation task must:

- Have focused automated tests for changed behavior.
- Pass formatting, lint, type-check, relevant tests, and affected builds.
- Preserve end-to-end encryption and never add plaintext to relay storage/logs.
- Validate untrusted input and enforce workspace/user boundaries.
- Document user-visible behavior and security-relevant decisions.
- Avoid hidden capability claims, unsafe retries, and silent fallback behavior.
- Include a manual verification note where automation cannot prove the
  experience.

## Major Risks and Mitigations

| Risk                                     | Impact | Mitigation                                                                         |
| ---------------------------------------- | ------ | ---------------------------------------------------------------------------------- |
| Agent interface changes                  | High   | Validate first, isolate adapters, pin versions, run conformance tests              |
| Vendor terms restrict use                | High   | Written review before adapter selection; do not ship disallowed modes              |
| Relay or token compromise                | High   | E2EE, action-bound approvals, short-lived tokens, device revocation                |
| Prompt injection or malicious repository | High   | Local policy engine, workspace isolation, deny dangerous actions                   |
| Duplicate execution after failure        | High   | Idempotency, leases, acknowledgements, `needs_review`, chaos tests                 |
| Browser key-storage limitations          | High   | Document threat model, prefer non-extractable keys, require re-pairing when needed |
| Scope creep                              | High   | Fixed MVP boundary and user approval between all 10 phases                         |
| Poor mobile connectivity                 | Medium | Sequence-based replay, local cache, resumable streams, batching                    |
| Large diffs/terminal output              | Medium | Pagination, virtualization, limits, performance tests                              |
| Small-team workload                      | Medium | Fake adapter, vertical slices, strict deferral of post-MVP features                |

## Decisions Required During Execution

- Phase 1: which agent offers the strongest supported integration and acceptable
  terms.
- Phase 2: final choice between a Next.js or Vite-based PWA, based on the
  smallest secure MVP.
- Phase 4: exact browser key-storage behavior and recovery UX after capability
  testing.
- Phase 10: whether private-alpha evidence is strong enough to plan a public
  beta.
