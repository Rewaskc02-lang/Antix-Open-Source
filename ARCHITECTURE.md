# AgentBridge Architecture

## MVP Shape

```text
Phone / PWA  <-- end-to-end encrypted -->  Blind Relay
                                                ^
                                                |
                                      outbound encrypted connection
                                                |
                                         Desktop Worker
                                                |
                                         Codex app-server
```

## Components

### Web client

The first client will be a mobile-first Vite PWA. It will hold a paired-device
key, encrypt commands, decrypt events, show approvals, and provide cancellation
and emergency-stop controls. Vite is selected for the MVP because the client is
a focused control surface and does not need server-rendered application logic.

### Relay

The relay authenticates devices, routes encrypted envelopes, stores encrypted
events and commands, and supports replay after reconnection. It must not receive
session decryption keys or content plaintext.

### Desktop worker

The worker opens an outbound connection to the relay, enforces workspace and
policy boundaries, redacts secrets, manages execution state, and translates
adapter events into the shared protocol.

### Agent adapter

The first adapter will use Codex app-server over local standard input/output.
The adapter will declare its supported capabilities and fail closed on unknown
protocol or approval messages.

## Repository Decisions

- TypeScript across product packages
- pnpm workspaces with explicit `workspace:` dependencies when packages begin
  depending on each other
- Turborepo for dependency-aware quality and build tasks
- Strict TypeScript and ESLint flat configuration
- Vitest with V8 coverage for package logic
- GitHub Actions for pull requests and pushes to `main`
- Node.js 24 as the CI baseline; newer local releases must remain compatible

## Architecture Rules

- No arbitrary remote shell.
- No inbound desktop listener.
- No plaintext user content in relay persistence or logs.
- No silent fallback when an adapter lacks a capability.
- No automatic retry after execution may have started.
- No production dependency may be added without a clear component owner and
  security purpose.

The detailed security boundaries are maintained in
[`docs/security/threat-model.md`](docs/security/threat-model.md).
