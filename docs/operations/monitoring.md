# Private-Alpha Monitoring

Monitor request count, error count, p50/p95 response time, WebSocket
connections, queue depth, lease conflicts, database connections, CPU, memory,
disk, and backup age. Client reporting must use error type and app version
only—never session content.

Advance the alpha only when error rate is within 10% of baseline, p95 latency is
within 20%, no new client error type appears, and the core phone flow succeeds.
Hold and investigate at smaller regressions. Roll back above twice the baseline
error rate, above 50% p95 regression, or for any security/integrity incident.

During the first hour after every deployment, verify `/health`, `/ready`, the
fake-agent phone flow, privacy-safe logs, the latest backup, and rollback
readiness. Record observations in the alpha scorecard.

## Sentry configuration

Create separate `antix-relay` and `antix-web` projects. Configure `SENTRY_DSN`
for the relay runtime and `VITE_SENTRY_DSN` for the web build in Preview and
Production. Tracing is disabled by default; set `SENTRY_TRACES_SAMPLE_RATE` to a
bounded value from `0` to `1` only after obtaining tester consent and confirming
the event scrubber in staging.

The SDK configuration removes user identity, arbitrary extras, request bodies,
headers, cookies, query strings, and breadcrumb data before transmission. Do not
enable Session Replay for the private alpha. Sentry alerts should report new
production errors and sustained error-rate regressions; they must not include
prompts, terminal text, diffs, pairing codes, bearer tokens, or email addresses.

Every relay response includes `x-request-id`, and server errors attach that
identifier plus the route template to the privacy-filtered error event. Use the
identifier to correlate Sentry with Vercel structured logs without logging
request contents.
