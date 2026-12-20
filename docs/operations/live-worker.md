# Pair a development Mac worker

Build the workspaces with `pnpm build`. Use a disposable or backed-up workspace.
The worker uses the locally signed-in Codex CLI. Set `ANTIX_CODEX_MODEL` if the
CLI default is unavailable for your account.

1. Run `node scripts/live-worker.mjs /absolute/workspace`.
2. Open the approval link printed in Terminal in a new tab in the same browser
   where you are signed in to Antix. Enter the confirmation code from Terminal
   and click **Authorize Mac**. The request expires after three minutes.
3. Return to the original Antix tab, paste the private pairing code printed in
   Terminal, and click **Connect to Mac**.

The browser uses its Clerk session to register the Mac. The Mac receives its own
relay credential over a one-time callback restricted to the same machine. Keep
the approval link and pairing code private.

Keep the process running. Each launch creates fresh sessions. Relay device
credentials issued by bootstrap expire after 15 minutes. The browser renews its
credential while signed in. If the worker prints a renewal link, open it in the
original browser profile and approve it. Keep the paired tab and worker open so
their existing session and replay position stay available. The terminal prints
the local recovery directory.

An already provisioned worker can still use `ANTIX_MAC_DEVICE_ID` and
`ANTIX_MAC_ACCESS_TOKEN` with the browser device ID as the second argument.

Enable handoffs, send a task, and choose **Stop agent** to interrupt it. Review
the returned handoff and choose **Continue in a fresh Codex session**. Copy the
handoff if you want to use a different agent manually.

For the local integration check, run `pnpm build`, then
`node scripts/demos/browser-worker-handoff.mjs`. This uses Chromium, temporary
device identities, an in-memory relay and two real Codex sessions.
