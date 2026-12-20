import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import {
  CodexAdapter,
  ProcessCodexConnectionFactory,
} from "../../adapters/codex/dist/index.js";
import * as mac from "../../services/desktop-worker/dist/index.js";

const workspace = await mkdtemp(join(tmpdir(), "antix-live-handoff-"));
try {
  const marker = randomUUID();
  const worker = new mac.DesktopWorker({
    adapters: new mac.AdapterManager([
      new CodexAdapter(new ProcessCodexConnectionFactory()),
    ]),
    workspaces: await mac.WorkspaceGuard.create([workspace]),
    policy: new mac.LocalPolicyEngine(),
    redactor: new mac.SecretRedactor([]),
    checkpoints: new mac.MemoryCheckpointStore(),
    audit: new mac.MemoryAuditStore(),
    handoffs: new mac.FileHandoffStore(workspace),
    decideApproval: async () => "rejected",
  });
  const base = { adapterId: "codex", workspacePath: workspace };
  const original = worker.run({
    ...base,
    commandId: "original",
    sessionId: randomUUID(),
    prompt: "Draft an extended test plan for a calculator. Do not use tools.",
    continuity: {
      enabled: true,
      projectName: "Calculator",
      objective: "Verify handoff delivery",
      plannedSteps: ["Report the verification marker " + marker],
      pendingCommands: [],
    },
  });
  const cancellation = async () => {
    for (let attempt = 0; attempt < 100; attempt++) {
      await delay(100);
      if (await worker.cancel("original", "Controlled interruption")) return;
    }
    throw new Error("First session did not become cancellable");
  };
  const [events] = await Promise.all([original, cancellation()]);
  assert.equal(events.at(-1)?.type, "session.cancelled");
  const handoff = await readFile(join(workspace, "original.md"), "utf8");
  const resumed = await worker.run({
    ...base,
    commandId: "replacement",
    sessionId: randomUUID(),
    prompt:
      "Read the following handoff and report its verification marker. Do not use tools.\n" +
      handoff,
  });
  assert.equal(resumed.at(-1)?.type, "session.completed");
  assert.ok(
    resumed.some(
      (event) =>
        event.type === "assistant.message.completed" &&
        event.payload.text.includes(marker),
    ),
  );
  console.log(
    "Fresh Codex session recovered the marker from the cancelled worker command.",
  );
} finally {
  await rm(workspace, { recursive: true, force: true });
}
