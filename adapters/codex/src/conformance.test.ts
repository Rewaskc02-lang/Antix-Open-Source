import { runAdapterSessionConformance } from "@agentbridge/agent-adapter";
import { describe, expect, it } from "vitest";

import { CodexAdapter } from "./adapter.js";
import type { CodexConnection, RpcMessage } from "./connection.js";

describe("Codex adapter conformance", () => {
  it("passes the applicable ordered session and approval checks", async () => {
    const responses: unknown[] = [];
    const connection: CodexConnection = {
      versionOutput: "codex-cli 0.149.0",
      incoming: (async function* (): AsyncGenerator<RpcMessage> {
        yield {
          method: "item/agentMessage/delta",
          params: { delta: "working" },
        };
        yield {
          id: 50,
          method: "item/commandExecution/requestApproval",
          params: {
            threadId: "thread-conformance",
            turnId: "turn-conformance",
            itemId: "command-conformance",
            command: "pnpm test",
          },
        };
        yield {
          method: "turn/completed",
          params: { turn: { status: "completed" } },
        };
      })(),
      async request(method) {
        if (method === "initialize") return {};
        if (method === "thread/start")
          return { thread: { id: "thread-conformance" } };
        if (method === "turn/start")
          return { turn: { id: "turn-conformance" } };
        return {};
      },
      async notify() {},
      async respond(_id, result) {
        responses.push(result);
      },
      async close() {},
    };
    const report = await runAdapterSessionConformance(
      new CodexAdapter({ open: async () => connection }),
      {
        sessionId: "codex-conformance",
        prompt: "Run conformance",
        workspacePath: "/workspace",
      },
    );
    expect(report).toEqual({
      passed: true,
      checks: [
        "declared-capabilities",
        "ordered-events",
        "terminal-event",
        "approval-round-trip",
      ],
    });
    expect(responses).toEqual([{ decision: "accept" }]);
  });
});
