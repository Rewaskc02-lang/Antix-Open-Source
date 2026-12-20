import process from "node:process";

import {
  CodexAdapter,
  ProcessCodexConnectionFactory,
} from "../../adapters/codex/dist/index.js";

const options = parseArgs(process.argv.slice(2));
const adapter = new CodexAdapter(new ProcessCodexConnectionFactory(), {
  approvalPolicy: options.approvalPolicy,
});
const session = await adapter.startSession({
  sessionId: `phase7-${Date.now()}`,
  prompt: options.prompt,
  workspacePath: options.workspace,
});

let cancelTimer;
if (options.cancelAfterMs !== null) {
  cancelTimer = setTimeout(
    () => void session.cancel("Phase 7 cancellation demonstration"),
    options.cancelAfterMs,
  );
}

const eventCounts = {};
let approvals = 0;
let terminal = null;
for await (const event of session.events) {
  eventCounts[event.type] = (eventCounts[event.type] ?? 0) + 1;
  if (event.type === "approval.requested") {
    approvals += 1;
    await session.resolveApproval(event.payload.approvalId, options.decision);
  }
  if (event.type.startsWith("session.") && event.type !== "session.started") {
    terminal = event.type;
  }
}
clearTimeout(cancelTimer);

console.log(
  JSON.stringify(
    {
      adapter: adapter.id,
      capabilities: adapter.capabilities.list(),
      approvalDecision: options.decision,
      approvals,
      eventCounts,
      terminal,
    },
    null,
    2,
  ),
);

function parseArgs(args) {
  const values = {
    workspace: process.cwd(),
    prompt: "Reply with exactly AGENTBRIDGE_CODEX_READY. Do not use tools.",
    decision: "rejected",
    cancelAfterMs: null,
    approvalPolicy: "on-request",
  };
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === "--workspace") values.workspace = args[++index];
    else if (args[index] === "--prompt") values.prompt = args[++index];
    else if (args[index] === "--approve") values.decision = "approved";
    else if (args[index] === "--reject") values.decision = "rejected";
    else if (args[index] === "--cancel-after-ms")
      values.cancelAfterMs = Number(args[++index]);
    else if (args[index] === "--untrusted") values.approvalPolicy = "untrusted";
    else throw new Error(`Unknown argument: ${args[index]}`);
  }
  return values;
}
