# Your first Antix contribution

Pick one behavior you can reproduce. The web demo uses a fake agent, so you can
work without a Mac worker, a hosted account or API keys.

[Open starter issues](https://github.com/Rewaskc02-lang/Antix-Open-Source/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22) · [Advanced tasks](https://github.com/Rewaskc02-lang/Antix-Open-Source/issues?q=is%3Aissue+is%3Aopen+label%3A%22help+wanted%22)

Check the thread for an active contributor. Comment with a concrete test plan.

> I can reproduce the stale copy notice. I'll test copying, editing and copying
> again, then clear the notice when the prompt changes.

## Choose a path

- **React feedback** · [Copy notice #24](https://github.com/Rewaskc02-lang/Antix-Open-Source/issues/24)
  starts in [the continuity panel](apps/web/src/continuity-panel.tsx).
  Mock the clipboard and check what a user sees after editing.
- **Browser APIs** · [Camera retry #23](https://github.com/Rewaskc02-lang/Antix-Open-Source/issues/23)
  starts in [the QR scanner](apps/web/src/qr-scanner.tsx).
  Mock the reader so reviewers can repeat the test without a camera.
- **TypeScript recovery** · [Replay cursor #26](https://github.com/Rewaskc02-lang/Antix-Open-Source/issues/26)
  starts in [the event cache](apps/web/src/event-cache.ts).
  Follow the example below before changing sequence validation.

## Run one test first

From your fork's root with Node.js 24+ and pnpm 12.5.1, run

```sh
pnpm install --frozen-lockfile
pnpm --filter @agentbridge/web test event-cache.test.ts
```

Open [the existing tests](apps/web/src/event-cache.test.ts). Predict the cursor
after each delivery before looking at the implementation.

1. Receive events 1 and 3. Keep both, but acknowledge only 1.
2. Receive 2 and another copy of 1. The gap is closed, so acknowledge 3.
3. Receive 3 again. Neither the event list nor the cursor should change.

[See the worked example in PR #25](https://github.com/Rewaskc02-lang/Antix-Open-Source/pull/25).
For UI work, follow the [demo instructions](README.md) and replace the test
filename with the relevant component test.

## Make review easy

Write a failing test, fix the behavior and run the focused test again. Follow
[CONTRIBUTING.md](CONTRIBUTING.md) for the full checks, including
`pnpm check` and `pnpm audit`. Open a PR against `main` with the issue link,
before and after behavior, and the commands you ran. Flag any checks you
couldn't run. Use fictional data in screenshots and logs. Report security
concerns through [SECURITY.md](SECURITY.md).
