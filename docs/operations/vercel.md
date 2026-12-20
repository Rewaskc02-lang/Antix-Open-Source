# Vercel services deployment

The root `vercel.json` deploys Antix as one Vercel project with two services.
The public route contract deliberately matches the existing application routes:

| Service | Repository root | Public routes                |
| ------- | --------------- | ---------------------------- |
| `relay` | `apps/relay`    | `/v1/*`, `/health`, `/ready` |
| `web`   | `apps/web`      | Every remaining route        |

The `/v1/*` rewrite includes the relay WebSocket endpoint at `/v1/ws`. Vercel
passes the original path to a service, so these rewrites do not require a second
prefix in Fastify or changes to the desktop worker's relay URL.

## Bindings

There is no service binding in the current configuration. The static Vite app
does not call the relay from a server runtime, and Vercel service bindings are
not available to browser code or during a Vite build. The desktop worker is an
external client running on the user's Mac, so it reaches the public `/v1/ws`
route instead of an internal service URL.

If a server-side web service is added later and it calls the relay, declare the
binding on that calling service and read the injected URL only at runtime. Do
not create or set the binding environment variable manually.

## Required environment and data setup

1. Provision a managed PostgreSQL database and add `DATABASE_URL` to Preview and
   Production in the Vercel project settings. This is an external managed
   dependency, not an Antix service binding.
2. Run `pnpm --filter @agentbridge/relay migrate` with `DATABASE_URL` set before
   sending traffic to the relay. The runner serializes concurrent migration
   attempts, records SHA-256 checksums, and refuses to continue if an applied
   migration file has changed.
3. Keep Fluid compute enabled for the relay's WebSocket endpoint.
4. Run `vercel dev --local` from the repository root to exercise all services
   and routing together.
5. Check `/health` for process health and `/ready` for database readiness after
   each deployment.

## Managed private-alpha sign-in

Antix uses Clerk for managed email links and passkeys. Configure these values
for both Preview and Production:

- `VITE_CLERK_PUBLISHABLE_KEY`: the publishable browser key.
- `CLERK_JWT_KEY`: the PEM public key used by the relay to verify sessions
  without a network lookup.
- `CLERK_AUTHORIZED_PARTIES`: a comma-separated allowlist of exact HTTPS
  origins, such as `https://antix.example.com`.

The browser key is intentionally public. The JWT public key is not a signing
secret, but it should still be managed in deployment settings. Do not create a
`CLERK_SECRET_KEY`; the relay does not require one. In Clerk, enable passkeys
and email links and require email links to be completed in the same browser. The
web app fails closed with a setup message when the publishable key is missing,
and the relay bootstrap endpoint returns `503` when verification is not
configured.

The currently deployed Neon schema predates migration tracking. Before running
the migration command against that existing database, record
`001_blind_relay.sql` in `antix_schema_migrations` with its normalized SHA-256
checksum, or restore into a fresh database and let the runner apply every
migration. Never rerun `001_blind_relay.sql` directly against an existing
schema. After the baseline is present, the runner safely applies
`002_managed_identity.sql`.

For private-alpha shared rate limiting and encrypted event fan-out, connect an
Upstash Redis integration to both Preview and Production. Vercel must provide
`UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`; never expose either
value to browser code. The relay enables atomic shared counters and a
server-sent-event Redis subscription only when both are present, and fails
startup when the configuration is incomplete. Fan-out messages contain only the
encrypted relay event record and an ephemeral relay-instance identifier.

Never commit database credentials or a downloaded `.env` file.

## Scaling limitation to resolve before a broad launch

The Upstash integration shares rate-limit counters and encrypted event fan-out
across function instances. Connected WebSocket clients remain pinned to their
own function instance; the shared subscription forwards new ciphertext to each
instance, while PostgreSQL replay remains the durable recovery source. Keep
client replay and reconnection enabled because WebSocket and server-sent-event
connections can end at the function duration limit.
