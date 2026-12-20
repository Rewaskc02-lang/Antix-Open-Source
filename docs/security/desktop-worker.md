# Desktop Worker Safety Design

## Trust boundary

The macOS worker is the only component allowed to start a local agent session.
It opens an outbound WebSocket connection to the relay and does not expose a
listener or remote shell. Production relay URLs must use `wss:`; unencrypted
`ws:` is accepted only for loopback development.

The relay transports encrypted content. After authentication and local
decryption, the worker validates the command message again before it reaches an
adapter. Agent output is redacted locally before it is returned to the
encryption and transport boundary.

## Local controls

- Workspace roots are explicitly allowlisted and canonicalized with `realpath`.
  Relative traversal, absolute outside paths, and symlink escapes are rejected.
- The starter policy uses deny precedence. Destructive shell patterns and
  network commands are denied; reads are allowed by default; writes and other
  commands require approval.
- Emergency stop denies new work and cancels every active session.
- Each turn creates a local checkpoint record before the adapter starts.
- Audit files contain identifiers, event names, outcomes, and timestamps—not
  prompts, responses, terminal output, diffs, or secrets. State directories and
  files use owner-only permissions.
- Device private keys stay behind the Phase 4 secure-key backend interface. The
  worker receives public identity data and opaque sign/derive operations only.

## Crash and lease safety

The worker records `running` and `awaiting_approval` states in an atomically
replaced local journal. At startup, either state becomes `needs_review`. That
command ID cannot execute automatically again, because the worker cannot know
whether the interrupted agent already changed files.

A lease is renewed on a fixed interval. A rejected renewal or network error
stops the renewer and invokes the lease-loss callback so the active session can
be cancelled. Reconnect delays use bounded exponential backoff, capped at one
minute.

## Remaining limits

The Phase 6 file checkpoint is durable safety metadata, not a full source-tree
snapshot. Git-aware rollback and packaged macOS Keychain wiring remain later
packaging work. Phase 6 uses the fake adapter; the first production adapter is
Phase 7.

## Implementation references

- Node.js `fsPromises.realpath` documentation:
  <https://nodejs.org/download/release/v24.22.2/docs/api/fs.html#fspromisesrealpathpath-options>
- `ws` client documentation and examples: <https://github.com/websockets/ws>
- Node.js file modes and atomic filesystem operations:
  <https://nodejs.org/download/release/v24.22.2/docs/api/fs.html>
