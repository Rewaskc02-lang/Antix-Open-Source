# Phase 10 Security Review

Date: 2026-11-28

## Scope and trust boundaries

Reviewed phone input, encrypted relay transport and storage, PostgreSQL access,
desktop-worker workspace access, adapter output, approvals, and deployment
configuration using STRIDE and the OWASP web and LLM risk categories.

## Findings resolved by design and tests

- Spoofing: bearer tokens are digested, expire, and are tied to active devices.
- Tampering/replay: authenticated encryption, sequence checks, idempotency keys,
  leases, exact-action approval hashes, and expiry checks fail closed.
- Repudiation: privacy-safe local audit records retain identifiers and outcomes.
- Disclosure: the relay stores ciphertext and metadata only; logs redact auth.
- Denial of service: body/frame limits, queue limits, timeouts, and rate
  limiting bound resource use.
- Elevation: session membership, row-level policies, workspace canonicalization,
  deny-first local policy, and approval gates limit authority.
- Prompt injection/model output: adapter output is untrusted, rendered as text,
  redacted locally, and cannot bypass code-enforced workspace or approval rules.

Automated abuse cases cover malformed envelopes, replay, path/symlink escape,
oversized frames, stale approvals, duplicate commands, revoked devices, secret
redaction, and uncertain crash recovery.

## Open release gates

There are no known critical or high dependency findings. Public release remains
blocked on an independent cryptography/application security review, signed and
notarized macOS packaging, legal review of adapter distribution and branding,
real assistive-technology testing, and a completed trusted-tester alpha. These
are explicit human/external gates, not claims that software tests can satisfy.
