# Your first Antix contribution

The demo uses a fake agent. You can start without a Mac or API keys.

[Find a starter issue](https://github.com/Rewaskc02-lang/Antix-Open-Source/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22)

[Explore advanced work](https://github.com/Rewaskc02-lang/Antix-Open-Source/issues?q=is%3Aissue+is%3Aopen+label%3A%22help+wanted%22)

Check the thread for active work. Comment with a test plan like this one.

> I'll test copying, editing and copying again in the prompt editor.

## Choose a path

### React feedback

[Copy notice #24](https://github.com/Rewaskc02-lang/Antix-Open-Source/issues/24)

Mock the clipboard in a [panel](apps/web/src/continuity-panel.tsx) test.

### Browser APIs

[Camera retry #23](https://github.com/Rewaskc02-lang/Antix-Open-Source/issues/23)

Mock the reader in a [scanner](apps/web/src/qr-scanner.tsx) test.

### TypeScript recovery

[Replay cursor #26](https://github.com/Rewaskc02-lang/Antix-Open-Source/issues/26)

Start with the [event cache](apps/web/src/event-cache.ts).

## Run one test first

Use Node.js 24+ and pnpm 12.5.1 from the root of your fork.

```sh
pnpm install --frozen-lockfile
pnpm --filter @agentbridge/web test event-cache.test.ts
```

Open [the tests](apps/web/src/event-cache.test.ts). Predict the cursor.

1. Receive 1 and 3. Keep both, but acknowledge only 1.
2. Receive 2 and another 1. The gap closes, so acknowledge 3.
3. Receive 3 again. The list and cursor should stay the same.

[See the worked example in PR #25](https://github.com/Rewaskc02-lang/Antix-Open-Source/pull/25)

For UI work, follow the [demo instructions](README.md).

## Make review easy

Write a failing test, fix the behavior and run the test again.

Follow [CONTRIBUTING.md](CONTRIBUTING.md) for the full checks.

Run `pnpm check` and `pnpm audit`. Flag any checks you couldn't run.

Open a PR against `main`. Link the issue and show what changed.

Use fictional data in screenshots. Follow [SECURITY.md](SECURITY.md).
