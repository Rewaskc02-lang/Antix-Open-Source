# Antix Private Alpha

Status: engineering candidate, not publicly released.

## Engineering status

The repository now supplies managed sign-in integration, database-backed
identity provisioning, shared rate limits and encrypted fan-out, privacy-safe
error reporting, migration automation, PostgreSQL restore drills, browser tests,
and deployment smoke tests. These are implemented and covered by local and CI
quality gates.

The following gates require an account owner or an independent human and are
therefore not completed by repository code:

- connect Clerk, Upstash, Sentry, uptime monitoring, and the final domain;
- baseline and migrate the existing production Neon database;
- enroll in the Apple Developer Program, then sign and notarize a real macOS app
  wrapper;
- run an independent security/privacy review and a trusted-tester exercise.

Do not describe the alpha as production-ready until all four are evidenced.

This alpha is limited to trusted testers using disposable or backed-up
workspaces. The macOS worker is currently an unsigned developer artifact; macOS
may block it, and testers must never be instructed to disable system security.
Distribute source-built artifacts only to people who understand this limitation.

## macOS signing and update plan

Before wider distribution, create a minimal app wrapper for the desktop worker,
sign it with a Developer ID Application certificate, notarize it with Apple,
staple the ticket, and publish signed checksums. Updates must use a signed feed,
verify the downloaded signature before replacement, and retain the previous
version for rollback. Do not add silent self-update behavior to the unsigned
alpha.

## Alpha success measures

- Setup to first fake-agent prompt: under 20 minutes.
- Core phone task success: at least 9 of 10 attempts.
- Reconnect failures: zero silent losses or duplicate executions.
- Approval decisions: every decision shows the exact action and expires.
- Tester trust: all testers can explain where plaintext exists and does not.

Record setup time, task outcome, reconnect events, and feedback in the alpha
scorecard. Do not record prompts, source code, terminal output, credentials, or
other sensitive content.

## Stop conditions

Stop the alpha for any plaintext relay leak, cross-user access, double
execution, unrecoverable data loss, or high-severity dependency vulnerability.
