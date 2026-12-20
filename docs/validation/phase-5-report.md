# Phase 5 Blind Relay Verification Report

**Date:** 2026-11-27

**Result:** Passed; awaiting user confirmation before Phase 6

## Delivered

- Fastify 5 relay service with active-device bearer authentication
- Authenticated device registration, session membership, and revocation APIs
- PostgreSQL migration and rollback for users, devices, tokens, sessions,
  encrypted events, commands, approvals, and audit metadata
- Explicit ownership checks plus seven PostgreSQL row-level security policies
- Closed HTTP and WebSocket validation with 256 KiB limits and rate limiting
- Authenticated WebSockets with heartbeat, acknowledgement, deduplication,
  ordered replay after sequence, reconnect recovery, and graceful shutdown
- PostgreSQL encrypted-event persistence and atomic command leases
- Liveness/readiness probes and structured logs that omit bodies and tokens
- Runnable relay entry point and encrypted client-to-client demonstration

## Automated Evidence

- Full repository format, lint, type-check, test, and build command: passed
- Repository tests: 95 passed in the default suite
- PostgreSQL-enabled suite: 98 passed, including 19 relay tests
- Relay coverage with PostgreSQL: 85.66% statements, 81.94% branches, 92.10%
  functions, and 88.41% lines
- High-severity dependency audit: no known vulnerabilities
- Migration and rollback executed successfully against an isolated PostgreSQL
  database

## Required Reliability and Security Cases

- Two authorized devices exchange an encrypted event: passed
- Disconnect, missed delivery, reconnect, and ordered replay: passed
- Duplicate delivery produces an acknowledgement without a second broadcast:
  passed
- Session-wide sequence conflicts are rejected: passed
- Cross-user session access: denied
- Revoked-device authentication: denied immediately
- Same-user device registration and cross-user device-ID takeover protection:
  passed
- One-live-command-lease invariant and post-expiry takeover: passed
- Invalid UUIDs, extra fields, and malformed WebSocket frames: rejected
- API rate limit and maximum WebSocket payload configuration: passed
- Database and structured-log plaintext-canary scans: passed

## Demonstration Evidence

`pnpm demo:relay` connected independent phone and desktop devices through the
authenticated relay, delivered sequence 1, and reported only ciphertext-safe
stored fields. It reported `plaintextStored: false`.

## Operational Limits Before Production

- Production requires TLS termination and a separately provisioned, least-
  privilege PostgreSQL application role so row-level security is effective.
- The current rate limiter is per relay process. A shared limiter is required
  only when deployment expands to multiple relay instances.
- Metrics export and distributed tracing belong to the deployment hardening
  phase; Phase 5 provides request correlation and structured operational logs.
- The desktop worker, real agent execution path, and PWA are intentionally not
  connected yet.
- An independent security review remains required before any public release.

## Sources

- [Fastify validation and serialization](https://fastify.dev/docs/latest/Reference/Validation-and-Serialization/)
- [Fastify logging](https://fastify.dev/docs/latest/Reference/Logging/)
- [`@fastify/websocket`](https://github.com/fastify/fastify-websocket)
- [node-postgres parameterized queries](https://node-postgres.com/features/queries)
- [node-postgres transactions](https://node-postgres.com/features/transactions)
- [PostgreSQL row security policies](https://www.postgresql.org/docs/current/ddl-rowsecurity.html)
