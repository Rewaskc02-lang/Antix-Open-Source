# Phase 9 Recovery and Chaos Report

Date: 2026-11-28

## Result

Phase 9 passes its automated recovery gate. Commands that have not started can
retry within a strict cap. Commands that may have started are quarantined as
`needs_review` and cannot automatically run again.

Final verification: the full quality command passed with 157 automated tests
passing and 5 environment-dependent integration tests skipped. Both mobile
Chrome and mobile Safari projects passed the 4 browser flow/accessibility tests.
The dependency audit reported no known vulnerabilities.

## Safety properties proved

- Offline command records contain ciphertext, nonce, key ID, routing IDs, and
  timestamps only. Queue inspection, reorder, cancellation, and expiry do not
  require plaintext.
- One idempotency key is bound to one payload. Reusing it with different content
  fails closed.
- A command moves from claimed to started before its external effect. Recovery
  retries a claim interrupted before start, but quarantines a started command.
- Retry attempts are capped. Duplicate or reordered delivery does not increase
  the execution count after completion.
- Approval decisions are bound to the exact action hash and expire at a fixed
  time.
- Push notifications use fixed generic text. They carry only a validated session
  ID and open that encrypted session; command text and output are excluded.
- Device revocation removes session membership and releases the device's active
  leases. Session revocation and the global kill switch block new worker claims.

## Chaos scenarios

| Scenario                           | Expected outcome                  | Automated evidence     |
| ---------------------------------- | --------------------------------- | ---------------------- |
| 100 duplicate/reordered deliveries | One execution                     | `chaos.test.ts`        |
| Network loss before start          | Retry within cap                  | `chaos.test.ts`        |
| Worker crash after start           | `needs_review`, no retry          | `chaos.test.ts`        |
| Relay/ledger restart               | State restored before recovery    | `chaos.test.ts`        |
| Stale or changed approval          | Decision rejected                 | `reliability.test.ts`  |
| Expired offline command            | Never leased                      | `reliability.test.ts`  |
| Revoked device holding lease       | Access removed and lease released | `memory-store.test.ts` |

## Manual demonstration notes

The production PWA build contains push and notification-click handlers. A valid
generic event opens `/?session=<validated-id>`. Invalid payloads, extra fields,
and unsafe session IDs are ignored. Browser end-to-end tests cover the existing
phone control flow; live push delivery still requires an HTTPS deployment and a
real push subscription, which belongs to the private-alpha deployment in
Phase 10.
