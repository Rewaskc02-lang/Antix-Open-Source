# Changelog

## [Unreleased]

### Added

- Mobile-first encrypted control surface with pairing, approvals, diffs,
  terminal viewing, cancellation, and emergency stop.
- Offline encrypted command queue with replay-safe recovery and privacy-safe
  notifications.
- Codex app-server adapter behind local workspace and approval controls.
- Private-alpha Docker Compose deployment, TLS gateway, health checks, database
  migrations, backup/restore scripts, rollback guidance, and security review.

### Security

- Exact-action approval binding, device/session revocation, capped retries,
  crash quarantine, plaintext canary tests, rate limits, and security headers.

### Known limitations

- The macOS worker artifact is unsigned and not suitable for public release.
- Public release requires independent security and legal review plus completed
  alpha and assistive-technology testing.
