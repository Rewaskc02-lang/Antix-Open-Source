import { FakeAgentAdapter } from "../../packages/agent-adapter/dist/index.js";

async function approvedSession() {
  const session = await new FakeAgentAdapter().startSession({
    sessionId: "demo-approved",
    prompt: "Demonstrate approval through completion",
    workspacePath: "/demo/workspace",
  });
  const events = [];
  for await (const event of session.events) {
    events.push(event.type);
    if (event.type === "approval.requested") {
      await session.resolveApproval(event.payload.approvalId, "approved");
    }
  }
  return events;
}

async function cancelledSession() {
  const session = await new FakeAgentAdapter().startSession({
    sessionId: "demo-cancelled",
    prompt: "Demonstrate safe cancellation",
    workspacePath: "/demo/workspace",
  });
  await session.cancel("Demonstration cancellation");
  const events = [];
  for await (const event of session.events) events.push(event.type);
  return events;
}

const report = {
  approved: await approvedSession(),
  cancelled: await cancelledSession(),
};

console.log(JSON.stringify(report, null, 2));
