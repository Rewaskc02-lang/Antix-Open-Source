# Phase 8 Validation Report

Date: 2026-11-28

## Outcome

Phase 8 is complete on `feature/phase-8-mobile-pwa`. Antix now provides an
installable, mobile-first PWA that completes the core phone-to-fake-agent flow.
Phase 9 has not started.

## Delivered

- Welcome, email sign-in demonstration, camera QR scanning, one-time code
  fallback, matching-code verification, and trusted-device view.
- Device status, workspace and adapter selection, session creation, and a
  streamed-session control surface.
- Plain-language approval summary with allow and deny actions.
- Read-only diff and terminal tabs, session cancellation, and emergency stop.
- Explicit capability summary that explains unavailable resume support.
- Online/reconnecting status and sequence-based replay merging that removes
  duplicates after reconnect.
- Cache-safe state: only the last acknowledged sequence is stored in session
  storage; prompts, responses, diffs, terminal output, and credentials are not
  persisted there.
- Installable manifest and a service worker restricted to static same-origin
  assets. API traffic is never cached.
- Keyboard focus styles, screen-reader landmarks and status announcements, large
  touch targets, reduced-motion support, and responsive layouts.

## Automated evidence

| Check                          | Result                              |
| ------------------------------ | ----------------------------------- |
| Full `pnpm check` quality gate | PASS                                |
| Root and workspace tests       | 140 passed, 5 intentionally skipped |
| PWA component and state tests  | 7 passed                            |
| Mobile Playwright tests        | 4 passed                            |
| Browser engines                | Chromium and WebKit                 |
| Responsive widths              | 320, 375, 414, and 768 px           |
| WCAG 2 A/AA automated scan     | No violations found                 |
| Horizontal overflow            | None at tested widths               |
| PWA statement coverage         | 74.52%                              |
| PWA branch coverage            | 80.59%                              |
| PWA line coverage              | 79.16%                              |
| Package builds                 | 8 passed                            |
| High-severity dependency audit | No known vulnerabilities            |

## Manual visual review

The final mobile session screen was captured from an isolated Chromium profile
and inspected. It has clear state hierarchy, readable terminal output, distinct
active tabs, large controls, and a prominent emergency stop. The browser console
had no application errors or warnings.

## Known limits

- Phase 8 uses the deterministic fake-agent journey for repeatable UI tests.
  Connecting the same screens to live encrypted relay traffic is part of the
  following reliability and recovery work.
- The sign-in screen is intentionally a demonstration boundary; production
  passkeys or email-link delivery require deployment identity configuration.
- Camera QR scanning requires browser camera permission. Manual one-time code
  entry remains available when permission is unavailable.
- Automated accessibility checks do not replace testing with people who use
  assistive technology.

## Sign-off

Engineering verification is complete. The checklist's user-confirmation item
remains open until the user explicitly approves moving to Phase 9.
