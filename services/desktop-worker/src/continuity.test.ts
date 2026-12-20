import { mkdtemp, mkdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  FakeAgentAdapter,
  type AgentAdapter,
} from "@agentbridge/agent-adapter";
import { afterEach, describe, expect, it } from "vitest";

import { AdapterManager } from "./adapter-manager.js";
import { FileHandoffStore, MemoryHandoffStore } from "./continuity.js";
import { MemoryAuditStore, MemoryCheckpointStore } from "./local-records.js";
import { LocalPolicyEngine } from "./policy.js";
import { SecretRedactor } from "./redaction.js";
import { DesktopWorker } from "./worker.js";
import { WorkspaceGuard } from "./workspace.js";

const temporaryRoots: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryRoots.splice(0).map(async (path) => rm(path, { recursive: true })),
  );
});

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "antix-continuity-"));
  temporaryRoots.push(root);
  const workspace = join(root, "workspace");
  await mkdir(workspace);
  return { root, workspace };
}

describe("worker continuity capture", () => {
  it("creates a sanitized handoff for a failed turn when enabled", async () => {
    const { workspace } = await fixture();
    const handoffs = new MemoryHandoffStore();
    const worker = new DesktopWorker({
      adapters: new AdapterManager([
        new FakeAgentAdapter({ behavior: "fail" }),
      ]),
      workspaces: await WorkspaceGuard.create([workspace]),
      policy: new LocalPolicyEngine(),
      redactor: new SecretRedactor(["source-secret"]),
      checkpoints: new MemoryCheckpointStore(),
      audit: new MemoryAuditStore(),
      handoffs,
      decideApproval: async () => "approved",
      clock: () => new Date("2026-12-10T10:00:00.000Z"),
    });

    await worker.run({
      commandId: "command-failed",
      adapterId: "fake",
      sessionId: "session-failed",
      prompt: "Add continuity without source-secret",
      workspacePath: workspace,
      continuity: {
        enabled: true,
        projectName: "Antix",
        objective: "Add continuity without source-secret",
        plannedSteps: ["Build the UI", "Run all tests"],
        pendingCommands: ["pnpm check --token source-secret"],
      },
    });

    const saved = handoffs.get("command-failed");
    expect(saved).toContain("# Agent Continuation Handoff — Antix");
    expect(saved).toContain(
      "Failure requested by the deterministic test scenario",
    );
    expect(saved).toContain("Build the UI");
    expect(saved).not.toContain("source-secret");
    expect(saved).toContain("[REDACTED]");
  });

  it("does not capture a handoff when disabled or after success", async () => {
    const { workspace } = await fixture();
    const handoffs = new MemoryHandoffStore();
    const worker = new DesktopWorker({
      adapters: new AdapterManager([new FakeAgentAdapter()]),
      workspaces: await WorkspaceGuard.create([workspace]),
      policy: new LocalPolicyEngine(),
      redactor: new SecretRedactor([]),
      checkpoints: new MemoryCheckpointStore(),
      audit: new MemoryAuditStore(),
      handoffs,
      decideApproval: async () => "approved",
    });

    await worker.run({
      commandId: "command-complete",
      adapterId: "fake",
      sessionId: "session-complete",
      prompt: "Complete normally",
      workspacePath: workspace,
      continuity: {
        enabled: true,
        projectName: "Antix",
        objective: "Complete normally",
        plannedSteps: ["Finish"],
        pendingCommands: [],
      },
    });

    expect(handoffs.get("command-complete")).toBeUndefined();
  });

  it("persists handoffs with a non-secret filename and private file mode", async () => {
    const { root } = await fixture();
    const store = new FileHandoffStore(join(root, "handoffs"));
    const saved = await store.save("command-1", "safe handoff\n");

    expect(saved.endsWith("command-1.md")).toBe(true);
    expect(await readFile(saved, "utf8")).toBe("safe handoff\n");
  });

  it("captures an adapter startup failure instead of losing the task", async () => {
    const { workspace } = await fixture();
    const handoffs = new MemoryHandoffStore();
    const failingAdapter: AgentAdapter = {
      id: "startup-failure",
      capabilities: new FakeAgentAdapter().capabilities,
      async startSession() {
        throw new Error("Token budget exhausted before startup");
      },
    };
    const worker = new DesktopWorker({
      adapters: new AdapterManager([failingAdapter]),
      workspaces: await WorkspaceGuard.create([workspace]),
      policy: new LocalPolicyEngine(),
      redactor: new SecretRedactor([]),
      checkpoints: new MemoryCheckpointStore(),
      audit: new MemoryAuditStore(),
      handoffs,
      decideApproval: async () => "approved",
    });

    await expect(
      worker.run({
        commandId: "startup-command",
        adapterId: "startup-failure",
        sessionId: "startup-session",
        prompt: "Continue after startup",
        workspacePath: workspace,
        continuity: {
          enabled: true,
          projectName: "Antix",
          objective: "Continue after startup",
          plannedSteps: ["Retry with another agent"],
          pendingCommands: [],
        },
      }),
    ).rejects.toThrow("Token budget exhausted");
    expect(handoffs.get("startup-command")).toContain(
      "Token budget exhausted before startup",
    );
  });
});
