import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { FileCommandJournal } from "../../services/desktop-worker/dist/recovery.js";

const root = await mkdtemp(join(tmpdir(), "antix-worker-crash-demo-"));
try {
  const journalPath = join(root, "commands.json");
  const beforeCrash = new FileCommandJournal(journalPath);
  await beforeCrash.record({
    commandId: "demo-command",
    sessionId: "demo-session",
    state: "running",
    updatedAt: "2026-11-28T00:00:00.000Z",
  });

  // A fresh instance represents the worker process restarting after a crash.
  const afterRestart = new FileCommandJournal(journalPath);
  const recovered = await afterRestart.recoverInterrupted(
    new Date("2026-11-28T00:01:00.000Z"),
  );
  const canExecute = await afterRestart.canExecute("demo-command");

  console.log(
    JSON.stringify(
      {
        recoveredState: recovered[0]?.state,
        automaticRerunAllowed: canExecute,
        result:
          recovered[0]?.state === "needs_review" && !canExecute
            ? "PASS"
            : "FAIL",
      },
      null,
      2,
    ),
  );
  if (recovered[0]?.state !== "needs_review" || canExecute)
    process.exitCode = 1;
} finally {
  await rm(root, { recursive: true });
}
