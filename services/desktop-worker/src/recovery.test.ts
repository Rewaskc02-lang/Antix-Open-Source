import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { FileAuditStore, FileCheckpointStore } from "./local-records.js";
import { FileCommandJournal } from "./recovery.js";

const temporaryRoots: string[] = [];

async function stateFixture() {
  const stateDirectory = await mkdtemp(join(tmpdir(), "antix-state-"));
  temporaryRoots.push(stateDirectory);
  return stateDirectory;
}

afterEach(async () =>
  Promise.all(
    temporaryRoots.splice(0).map(async (path) => rm(path, { recursive: true })),
  ),
);

describe("persistent worker recovery", () => {
  it("persists privacy-safe audit metadata and checkpoint records with restrictive permissions", async () => {
    const stateDirectory = await stateFixture();
    const auditPath = join(stateDirectory, "audit.jsonl");
    const audit = new FileAuditStore(auditPath);
    const checkpoints = new FileCheckpointStore(
      join(stateDirectory, "checkpoints"),
    );

    await audit.append({
      commandId: "command-1",
      sessionId: "session-1",
      event: "command_started",
      outcome: "allowed",
      occurredAt: "2026-11-28T00:00:00.000Z",
    });
    const checkpoint = await checkpoints.create(
      "command-1",
      "/safe/workspace",
      new Date("2026-11-28T00:00:00.000Z"),
    );

    expect(
      JSON.parse(await readFile(checkpoint.storagePath, "utf8")),
    ).toMatchObject({ commandId: "command-1" });
    expect(await readFile(auditPath, "utf8")).not.toContain("prompt");
  });

  it("recovers an interrupted running command to needs_review without making it runnable", async () => {
    const stateDirectory = await stateFixture();
    const journalPath = join(stateDirectory, "commands.json");
    const journal = new FileCommandJournal(journalPath);
    await journal.record({
      commandId: "command-crashed",
      sessionId: "session-crashed",
      state: "running",
      updatedAt: "2026-11-28T00:00:00.000Z",
    });

    const restarted = new FileCommandJournal(journalPath);
    const recovered = await restarted.recoverInterrupted(
      new Date("2026-11-28T00:01:00.000Z"),
    );

    expect(recovered).toEqual([
      {
        commandId: "command-crashed",
        sessionId: "session-crashed",
        state: "needs_review",
        updatedAt: "2026-11-28T00:01:00.000Z",
      },
    ]);
    expect(await restarted.canExecute("command-crashed")).toBe(false);
  });

  it("also protects commands interrupted while awaiting approval", async () => {
    const stateDirectory = await stateFixture();
    const journal = new FileCommandJournal(
      join(stateDirectory, "commands.json"),
    );
    await journal.record({
      commandId: "command-approval",
      sessionId: "session-approval",
      state: "awaiting_approval",
      updatedAt: "2026-11-28T00:00:00.000Z",
    });

    expect(
      await journal.recoverInterrupted(new Date("2026-11-28T00:02:00.000Z")),
    ).toMatchObject([{ commandId: "command-approval", state: "needs_review" }]);
  });
});
