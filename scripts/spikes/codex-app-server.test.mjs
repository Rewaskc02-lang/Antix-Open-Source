import assert from "node:assert/strict";
import test from "node:test";

import {
  buildInitializeRequest,
  buildInterruptRequest,
  buildThreadStartRequest,
  buildTurnStartRequest,
  collectEventEvidence,
} from "./codex-app-server.mjs";

test("builds the documented app-server initialization handshake", () => {
  assert.deepEqual(buildInitializeRequest(), {
    method: "initialize",
    id: 0,
    params: {
      clientInfo: {
        name: "agentbridge_validation",
        title: "AgentBridge Validation Spike",
        version: "0.1.0",
      },
    },
  });
});

test("starts a persistent read-only thread in the selected workspace", () => {
  assert.deepEqual(buildThreadStartRequest("/tmp/agentbridge-spike"), {
    method: "thread/start",
    id: 1,
    params: {
      cwd: "/tmp/agentbridge-spike",
      approvalPolicy: "on-request",
      sandbox: "read-only",
      serviceName: "agentbridge_validation",
    },
  });
});

test("starts and interrupts a turn using recorded identifiers", () => {
  assert.deepEqual(buildTurnStartRequest("thr_123", "Reply READY."), {
    method: "turn/start",
    id: 2,
    params: {
      threadId: "thr_123",
      input: [{ type: "text", text: "Reply READY." }],
      approvalPolicy: "on-request",
      sandboxPolicy: { type: "readOnly" },
    },
  });

  assert.deepEqual(buildInterruptRequest("thr_123", "turn_456"), {
    method: "turn/interrupt",
    id: 3,
    params: { threadId: "thr_123", turnId: "turn_456" },
  });
});

test("collects machine-readable lifecycle evidence without message text", () => {
  const evidence = collectEventEvidence([
    { id: 0, result: { userAgent: "codex" } },
    { id: 1, result: { thread: { id: "thr_123" } } },
    {
      id: 2,
      result: { turn: { id: "turn_456", status: "inProgress" } },
    },
    {
      method: "item/agentMessage/delta",
      params: { delta: "secret response text" },
    },
    {
      method: "item/commandExecution/requestApproval",
      id: 99,
      params: { command: "example command" },
    },
    {
      method: "turn/completed",
      params: { turn: { id: "turn_456", status: "completed" } },
    },
  ]);

  assert.deepEqual(evidence, {
    initialized: true,
    threadStarted: true,
    turnStarted: true,
    streamedAgentDelta: true,
    approvalRequested: true,
    terminalStatus: "completed",
  });
  assert.equal(
    JSON.stringify(evidence).includes("secret response text"),
    false,
  );
  assert.equal(JSON.stringify(evidence).includes("example command"), false);
});
