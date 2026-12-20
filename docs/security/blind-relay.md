# Blind Relay Security Design

## Boundary

The relay authenticates users and devices, checks ownership, stores delivery
metadata, and routes encrypted frames. It is deliberately unable to decrypt
session content.

Allowed relay content fields are session, event, command, device, and key IDs;
sequence numbers; nonces; ciphertext; lease metadata; outcomes; and timestamps.
Prompts, responses, terminal output, diffs, approval text, private keys, raw
session keys, and bearer tokens are forbidden from database and log storage.

## Controls

- Bearer tokens are stored and compared as SHA-256 digests. Authentication also
  checks token expiry and device revocation.
- Every device, session, event, and command operation performs an explicit
  ownership or membership check. PostgreSQL row-level policies provide a second
  isolation boundary using a transaction-local `app.user_id` setting.
- The token lookup is a narrowly scoped `SECURITY DEFINER` function with a fixed
  search path. Public execution is revoked.
- SQL values are parameterized. Transactions use one checked-out PostgreSQL
  client from `BEGIN` through `COMMIT` or `ROLLBACK`.
- HTTP inputs use closed JSON Schemas. WebSocket frames use a closed runtime
  allowlist. HTTP bodies and WebSocket payloads are limited to 256 KiB.
- WebSocket compression is disabled, connections are authenticated before
  upgrade, heartbeat pings run every 30 seconds, and malformed frames receive
  generic errors without reflected content.
- Event IDs and sender sequences have database uniqueness constraints. Retries
  acknowledge the existing event without broadcasting a second logical event.
- Command leases are claimed with one conditional `UPDATE`, so two devices
  cannot acquire the same live lease.
- Logs contain stable event names, request IDs, safe routing IDs, and outcomes
  only. Request bodies and authorization headers are never logged.

## Operations

Apply `apps/relay/migrations/001_blind_relay.sql` with a database owner. Run the
service under a separate application role that has only the required table and
function privileges so row-level security applies. Set `DATABASE_URL`; `HOST`
defaults to `127.0.0.1` and `PORT` defaults to `3001`.

Health probes:

- `GET /health` checks process liveness.
- `GET /ready` checks database connectivity and returns 503 when unavailable.

Production must terminate TLS before the relay. Plain HTTP or `ws://` is only
acceptable for isolated local development.

## Verified Implementation Sources

- [Fastify validation and serialization](https://fastify.dev/docs/latest/Reference/Validation-and-Serialization/)
- [Fastify logging and request IDs](https://fastify.dev/docs/latest/Reference/Logging/)
- [`@fastify/websocket` lifecycle and payload limits](https://github.com/fastify/fastify-websocket)
- [node-postgres parameterized queries](https://node-postgres.com/features/queries)
- [node-postgres transactions](https://node-postgres.com/features/transactions)
- [PostgreSQL row security policies](https://www.postgresql.org/docs/current/ddl-rowsecurity.html)
