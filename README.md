<a href="https://rewaskc02-lang.github.io/Antix-Open-Source/">
  <img src="docs/assets/antix-recovery.svg" width="100%" alt="Antix recovery simulation. After a disconnect, event 2 arrives between events 1 and 3. The recovered session is ready for handoff. Open the interactive walkthrough." />
</a>

<p align="center">
  <strong><a href="https://rewaskc02-lang.github.io/Antix-Open-Source/">Try the walkthrough</a></strong>
  &nbsp; · &nbsp;
  <a href="START_HERE.md">Start contributing</a>
  &nbsp; · &nbsp;
  <a href="https://github.com/Rewaskc02-lang/Antix-Open-Source/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22">Good first issues</a>
  &nbsp; · &nbsp;
  <a href="https://github.com/Rewaskc02-lang/Antix-Open-Source/discussions">Discussions</a>
</p>

# Antix

Follow a local AI coding agent from your phone or browser.

When a connection drops, which commands finished? Which still need checking?

Antix helps you review the session and hand off unfinished work to another agent.

## See recovery in action

The walkthrough uses simulated events. No setup or account is required.

1. **Disconnect.** Events 1 and 3 arrive. Antix holds 3 and acknowledges 1.
2. **Reconnect.** Event 2 fills the gap. A repeat of 3 adds no duplicate.
3. **Hand off.** Review the test result and flag the unverified full suite.

[See how the replay test works](apps/web/src/reconnect.test.ts)

## Run the local demo

Antix is an open-source developer preview by Rewas Khatri and contributors.

The hosted alpha is invite-only. The local demo uses a fake agent.

Use Node.js 24+ and pnpm 12.5.1. No Mac worker or API key is required.

```sh
pnpm install --frozen-lockfile
VITE_DEMO_MODE=true pnpm --filter @agentbridge/web dev
```

Open the local URL printed by Vite. The demo uses a fake agent so you can
explore the browser flow without running a real coding task.

## Contribute

- Pick a
  [good first issue](https://github.com/Rewaskc02-lang/Antix-Open-Source/labels/good%20first%20issue).
  You can work on the local demo without a Mac worker or a hosted account.
- [Report a bug or suggest an improvement](https://github.com/Rewaskc02-lang/Antix-Open-Source/issues/new/choose).
  For suspected vulnerabilities, follow the [security policy](SECURITY.md).
- [Fork the repository](https://github.com/Rewaskc02-lang/Antix-Open-Source/fork),
  make a focused change, and open a pull request from your fork into `main`. See
  the [contributing guide](CONTRIBUTING.md) for checks and review tips.

## About Antix

Antix is the home of AgentBridge, an early-stage project that pairs a phone or
browser with a coding agent running on a developer's computer. Its design keeps
the developer in control: the desktop worker makes outbound connections only,
the relay cannot read session content, sensitive traffic is end-to-end
encrypted, and risky actions require explicit approval.

## Why Antix?

- **Work from anywhere:** monitor and guide a local coding agent from another
  device.
- **Private by design:** keep source code and credentials away from the relay.
- **Human controlled:** require clear approval before sensitive operations.
- **Agent independent:** build toward one secure interface for multiple coding
  agents.
- **Continuity ready:** export a sanitized handoff when an agent stops, then
  continue with another agent without replaying uncertain commands.
- **Automation ready:** turn a project workflow into a guarded prompt for an
  automation-capable agent.

## Current Status

The ten-phase MVP engineering foundation is complete. Antix now includes the
installable mobile control surface, encrypted offline recovery, privacy-safe
notifications, a blind relay, an outbound-only desktop worker, the pinned Codex
adapter, private-alpha self-hosting files, recovery tests, and release guidance.

The source is an **open-source developer preview**. External security/legal
review, signed macOS packaging, a clean-machine Docker drill, and real
trusted-tester results remain release gates.

The first validated adapter target is Codex app-server. See
[`docs/validation/agent-notes.md`](docs/validation/agent-notes.md) for the Phase
1 evidence and limitations.

## Repository Layout

```text
apps/
  relay/                 Blind relay application shell
  web/                   Mobile-first PWA shell
packages/
  agent-adapter/         Adapter contract, fake adapter, and conformance kit
  crypto/                Device pairing and end-to-end session encryption
  continuity/            Agent handoffs and automation prompt generation
  foundation/            Shared foundation package
  protocol/              Versioned events, delivery, and command lifecycle
services/
  desktop-worker/        Outbound-only local worker shell
scripts/
  spikes/                Disposable integration-validation scripts
docs/
  security/              Threat model and security design
  validation/            Product and adapter validation evidence
tasks/                   Approved phased build plan and checklist
```

Protocol, cryptography, adapter SDK, policy, and database packages will be
introduced in the phases that define their behavior. Empty placeholder packages
are intentionally avoided.

## Requirements

- Node.js 24 or newer
- pnpm 12.5.1

## Setup

```sh
pnpm install --frozen-lockfile
pnpm check
```

Useful commands:

```sh
pnpm format
pnpm lint
pnpm typecheck
pnpm test
pnpm test:coverage
pnpm build
pnpm audit
pnpm package:macos-alpha
pnpm demo:fake
pnpm demo:pairing
pnpm demo:relay
pnpm demo:worker
pnpm demo:codex
pnpm demo:codex:guards
```

## Security

Do not report security problems through a public issue. Follow
[`SECURITY.md`](SECURITY.md). Never commit `.env` files, private keys, access
tokens, vendor credentials, or real user data.

## Documentation

- [Architecture](ARCHITECTURE.md)
- [Contribution guide](CONTRIBUTING.md)
- [Security policy](SECURITY.md)
- [Threat model](docs/security/threat-model.md)
- [Cryptography and key recovery](docs/security/cryptography.md)
- [Blind relay security design](docs/security/blind-relay.md)
- [Desktop worker safety design](docs/security/desktop-worker.md)
- [Agent continuity and automation specification](docs/specs/agent-continuity.md)
- [Codex adapter setup and capabilities](docs/adapters/codex.md)
- [Phase 7 Codex adapter validation report](docs/validation/phase-7-report.md)
- [Phase 8 mobile PWA validation report](docs/validation/phase-8-report.md)
- [Phase 9 recovery and chaos report](docs/phase-9-recovery-report.md)
- [Phase 10 release report](docs/validation/phase-10-report.md)
- [Private-alpha self-hosting](docs/operations/self-hosting.md)
- [Vercel services deployment](docs/operations/vercel.md)
- [Backup and restore](docs/operations/backup-and-restore.md)
- [Private-alpha rollback](docs/operations/rollback.md)
- [Privacy and data handling](docs/privacy.md)
- [Implementation plan](tasks/plan.md)
- [Phase 3 verification report](docs/validation/phase-3-report.md)
- [Phase 4 security verification report](docs/validation/phase-4-report.md)
- [Phase 5 blind relay verification report](docs/validation/phase-5-report.md)
- [Phase 6 desktop worker verification report](docs/validation/phase-6-report.md)

## License

Apache License 2.0. See [`LICENSE`](LICENSE).
