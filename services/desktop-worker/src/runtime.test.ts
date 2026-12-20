import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { FakeAgentAdapter } from "@agentbridge/agent-adapter";
import { afterEach, describe, expect, it } from "vitest";

import { AdapterManager } from "./adapter-manager.js";
import type { RelayChannel } from "./connection.js";
import { MemoryAuditStore, MemoryCheckpointStore } from "./local-records.js";
import { LocalPolicyEngine } from "./policy.js";
import { SecretRedactor } from "./redaction.js";
import { WorkerRelayRuntime } from "./runtime.js";
import { DesktopWorker } from "./worker.js";
import { WorkspaceGuard } from "./workspace.js";

const roots: string[] = [];
afterEach(async () =>
  Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true }))),
);

class LoopbackRelayChannel implements RelayChannel {
  #listener: ((message: string) => void) | null = null;
  readonly response: Promise<string>;
  private resolve: (message: string) => void = () => {};
  constructor() {
    this.response = new Promise((resolve) => (this.resolve = resolve));
  }
  send(message: string): void {
    this.resolve(message);
  }
  close(): void {}
  onMessage(listener: (message: string) => void): void {
    this.#listener = listener;
  }
  onClose(): void {}
  receive(message: object): void {
    this.#listener?.(JSON.stringify(message));
  }
}

describe("WorkerRelayRuntime", () => {
  it("runs a relay command through the fake adapter and sends redacted events back", async () => {
    const root = await mkdtemp(join(tmpdir(), "antix-relay-worker-"));
    roots.push(root);
    const workspace = join(root, "workspace");
    await mkdir(workspace);
    const worker = new DesktopWorker({
      adapters: new AdapterManager([new FakeAgentAdapter()]),
      workspaces: await WorkspaceGuard.create([workspace]),
      policy: new LocalPolicyEngine(),
      redactor: new SecretRedactor(["relay-secret-value"]),
      checkpoints: new MemoryCheckpointStore(),
      audit: new MemoryAuditStore(),
      decideApproval: async () => "approved",
    });
    const channel = new LoopbackRelayChannel();
    new WorkerRelayRuntime(worker, channel).start();

    channel.receive({
      type: "command.execute",
      command: {
        commandId: "relay-command-1",
        adapterId: "fake",
        sessionId: "relay-session-1",
        prompt: "Run the safe deterministic session",
        workspacePath: workspace,
      },
    });
    const response = JSON.parse(await channel.response) as {
      type: string;
      commandId: string;
      events: Array<{ type: string }>;
    };

    expect(response.type).toBe("worker.events");
    expect(response.commandId).toBe("relay-command-1");
    expect(response.events.at(-1)?.type).toBe("session.completed");
    expect(JSON.stringify(response)).not.toContain("relay-secret-value");
  });

  it("rejects malformed continuity context at the relay boundary", async () => {
    const root = await mkdtemp(join(tmpdir(), "antix-relay-worker-"));
    roots.push(root);
    const workspace = join(root, "workspace");
    await mkdir(workspace);
    const worker = new DesktopWorker({
      adapters: new AdapterManager([new FakeAgentAdapter()]),
      workspaces: await WorkspaceGuard.create([workspace]),
      policy: new LocalPolicyEngine(),
      redactor: new SecretRedactor([]),
      checkpoints: new MemoryCheckpointStore(),
      audit: new MemoryAuditStore(),
      decideApproval: async () => "approved",
    });
    const channel = new LoopbackRelayChannel();
    new WorkerRelayRuntime(worker, channel).start();

    channel.receive({
      type: "command.execute",
      command: {
        commandId: "relay-command-invalid",
        adapterId: "fake",
        sessionId: "relay-session-invalid",
        prompt: "Run",
        workspacePath: workspace,
        continuity: {
          enabled: "yes",
          projectName: "Antix",
          objective: "Invalid enabled value",
          plannedSteps: [],
          pendingCommands: [],
        },
      },
    });

    expect(JSON.parse(await channel.response)).toMatchObject({
      type: "worker.error",
      commandId: "unknown",
    });
  });
});
