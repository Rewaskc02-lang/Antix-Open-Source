#!/usr/bin/env node

import { spawn } from "node:child_process";
import process from "node:process";
import readline from "node:readline";
import { pathToFileURL } from "node:url";

export function buildInitializeRequest() {
  return {
    method: "initialize",
    id: 0,
    params: {
      clientInfo: {
        name: "agentbridge_validation",
        title: "AgentBridge Validation Spike",
        version: "0.1.0",
      },
    },
  };
}

export function buildThreadStartRequest(cwd) {
  return {
    method: "thread/start",
    id: 1,
    params: {
      cwd,
      approvalPolicy: "on-request",
      sandbox: "read-only",
      serviceName: "agentbridge_validation",
    },
  };
}

export function buildTurnStartRequest(threadId, prompt) {
  return {
    method: "turn/start",
    id: 2,
    params: {
      threadId,
      input: [{ type: "text", text: prompt }],
      approvalPolicy: "on-request",
      sandboxPolicy: { type: "readOnly" },
    },
  };
}

export function buildInterruptRequest(threadId, turnId) {
  return {
    method: "turn/interrupt",
    id: 3,
    params: { threadId, turnId },
  };
}

export function collectEventEvidence(messages) {
  const terminal = messages.findLast(
    (message) => message.method === "turn/completed",
  );

  return {
    initialized: messages.some((message) => message.id === 0 && message.result),
    threadStarted: messages.some(
      (message) => message.id === 1 && message.result?.thread?.id,
    ),
    turnStarted: messages.some(
      (message) =>
        (message.id === 2 && message.result?.turn?.id) ||
        message.method === "turn/started",
    ),
    streamedAgentDelta: messages.some(
      (message) => message.method === "item/agentMessage/delta",
    ),
    approvalRequested: messages.some(
      (message) =>
        message.method === "item/commandExecution/requestApproval" ||
        message.method === "item/fileChange/requestApproval" ||
        message.method === "item/permissions/requestApproval",
    ),
    terminalStatus: terminal?.params?.turn?.status ?? null,
  };
}

function parseArgs(argv) {
  const values = {
    cwd: process.cwd(),
    prompt: "Reply with exactly AGENTBRIDGE_READY. Do not use tools.",
    interruptAfterMs: null,
    timeoutMs: 60_000,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--cwd") values.cwd = argv[++index];
    else if (argument === "--prompt") values.prompt = argv[++index];
    else if (argument === "--interrupt-after-ms") {
      values.interruptAfterMs = Number(argv[++index]);
    } else if (argument === "--timeout-ms") {
      values.timeoutMs = Number(argv[++index]);
    } else if (argument === "--help") {
      values.help = true;
    } else {
      throw new Error(`Unknown argument: ${argument}`);
    }
  }

  return values;
}

function approvalResponse(message) {
  if (!message.id || !message.method?.includes("requestApproval")) return null;
  if (message.method === "item/permissions/requestApproval") {
    return { id: message.id, result: { permissions: [] } };
  }
  return { id: message.id, result: { decision: "decline" } };
}

export async function runSpike(options) {
  const child = spawn("codex", ["app-server", "--stdio"], {
    cwd: options.cwd,
    stdio: ["pipe", "pipe", "pipe"],
  });
  const lines = readline.createInterface({ input: child.stdout });
  const messages = [];
  let threadId;
  let turnId;
  let interruptTimer;
  let stderr = "";

  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk) => {
    stderr += chunk;
  });

  const send = (message) => child.stdin.write(`${JSON.stringify(message)}\n`);
  const timeout = setTimeout(() => child.kill("SIGTERM"), options.timeoutMs);

  send(buildInitializeRequest());

  for await (const line of lines) {
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      continue;
    }
    messages.push(message);

    const decline = approvalResponse(message);
    if (decline) send(decline);

    if (message.id === 0 && message.result) {
      send({ method: "initialized", params: {} });
      send(buildThreadStartRequest(options.cwd));
    } else if (message.id === 1 && message.result?.thread?.id) {
      threadId = message.result.thread.id;
      send(buildTurnStartRequest(threadId, options.prompt));
    } else if (message.id === 2 && message.result?.turn?.id) {
      turnId = message.result.turn.id;
      if (Number.isFinite(options.interruptAfterMs)) {
        interruptTimer = setTimeout(
          () => send(buildInterruptRequest(threadId, turnId)),
          options.interruptAfterMs,
        );
      }
    } else if (message.method === "turn/completed") {
      break;
    } else if (message.error) {
      break;
    }
  }

  clearTimeout(timeout);
  clearTimeout(interruptTimer);
  child.stdin.end();
  const exitCode = await new Promise((resolve) => child.once("close", resolve));
  const evidence = collectEventEvidence(messages);
  const protocolError = messages.find((message) => message.error)?.error;

  if (protocolError) {
    throw new Error(`App-server error: ${JSON.stringify(protocolError)}`);
  }
  if (
    !evidence.initialized ||
    !evidence.threadStarted ||
    !evidence.turnStarted
  ) {
    throw new Error(
      `Incomplete lifecycle evidence (exit ${exitCode}): ${stderr.trim()}`,
    );
  }

  return evidence;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(
      "Usage: node scripts/spikes/codex-app-server.mjs [--cwd PATH] [--prompt TEXT] [--interrupt-after-ms N] [--timeout-ms N]",
    );
    return;
  }
  const evidence = await runSpike(options);
  console.log(JSON.stringify(evidence, null, 2));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
