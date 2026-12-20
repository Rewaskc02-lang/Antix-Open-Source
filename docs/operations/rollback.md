# Private-Alpha Rollback Plan

## Triggers

Rollback immediately for a security finding, data-integrity error, plaintext in
relay storage or logs, error rate above twice baseline, or p95 latency more than
50% above baseline. Pause for investigation when a core phone flow fails once.

## Application rollback

1. Activate the worker kill switch and stop new sessions.
2. Record the active commit and take a database backup.
3. Check out the previous reviewed release commit.
4. Rebuild and restart the web and relay services.
5. Verify `/health`, `/ready`, logs, and the fake-agent phone flow.

## Database rollback

Prefer forward-fixing additive migrations. Use the matching `.down.sql` only
when its data-loss impact has been reviewed. For corruption, restore the last
verified backup while the relay is stopped, then re-pair devices if keys or
membership state may be inconsistent.

## Communication

Tell alpha testers what stopped working, whether any metadata was exposed, and
when it is safe to reconnect. Do not ask them to bypass browser or TLS warnings.
