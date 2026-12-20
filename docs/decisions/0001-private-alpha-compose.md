# ADR-001: Use Docker Compose for the Private Alpha

## Status

Accepted for private alpha only.

## Date

2026-11-28

## Context

The first trusted testers need a reviewable self-host path with TLS, PostgreSQL,
health checks, migrations, durable storage, and a simple rollback boundary. A
managed platform would add vendor accounts and data-processing decisions before
the product boundary is validated.

## Decision

Use Docker Compose with PostgreSQL, one-shot migrations, separate relay and web
images, and Caddy as the HTTPS gateway. Publish only ports 80 and 443. Keep the
database and relay internal to the Compose network.

## Alternatives considered

- Kubernetes: rejected for alpha because its operational surface is larger than
  the application and would slow tester setup.
- Managed hosting: deferred until data residency, privacy, and cost requirements
  are based on real tester evidence.
- Direct host installation: rejected because rollback and dependency isolation
  are harder to reproduce.

## Consequences

The alpha is easy to inspect and back up, but the operator owns the server, DNS,
TLS reachability, monitoring, and restore drills. Compose is not a commitment
for the public hosting architecture.
