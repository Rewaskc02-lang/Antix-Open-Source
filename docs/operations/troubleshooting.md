# Troubleshooting

## `/ready` returns 503

Check `docker compose ps` and the PostgreSQL health status. Then inspect only
metadata-safe relay logs with `docker compose logs relay`. Do not paste tokens,
prompts, diffs, or terminal output into support channels.

## TLS certificate is not ready

Confirm the domain resolves to the server and ports 80/443 are reachable. Do not
bypass a browser certificate warning. Keep the alpha closed until HTTPS works.

## Phone cannot pair

Confirm both devices use the same HTTPS origin, the one-time code is not
expired, and the six-digit verification codes match. If they differ, cancel and
start a new pairing. Never approve a mismatch.

## Worker will not start a command

Check that the workspace is allowlisted, the emergency stop is not active, the
device is not revoked, and the command is not expired or marked `needs_review`.
Review uncertain commands manually; never force an automatic retry.

## Codex adapter is rejected

Run `codex --version`. The alpha supports only the pinned range in the adapter
guide. Upgrade support requires a schema review and a new conformance run.

## Recovery order

1. Stop new sessions with the kill switch.
2. Save metadata-safe logs and note the active commit.
3. Check `/health` and `/ready`.
4. Test the deterministic fake adapter.
5. Roll back if integrity, authorization, or plaintext boundaries are uncertain.
