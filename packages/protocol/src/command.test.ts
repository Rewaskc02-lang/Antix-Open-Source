import { describe, expect, it } from "vitest";

import {
  acquireCommandLease,
  createCommand,
  recoverCommand,
  transitionCommand,
} from "./command.js";

const NOW = new Date("2026-11-27T10:00:00.000Z");
const LATER = new Date("2026-11-27T10:01:00.000Z");

function queuedCommand() {
  return createCommand({
    id: "command-1",
    sessionId: "session-1",
    idempotencyKey: "idempotency-1",
    createdAt: NOW.toISOString(),
    expiresAt: LATER.toISOString(),
  });
}

describe("command lifecycle", () => {
  it("moves through the approval path to completion", () => {
    const queued = queuedCommand();
    const leased = acquireCommandLease(
      queued,
      "worker-1",
      new Date("2026-11-27T10:00:30.000Z"),
      NOW,
    );
    const running = transitionCommand(leased, "running", NOW);
    const awaiting = transitionCommand(running, "awaiting_approval", NOW);
    const resumed = transitionCommand(awaiting, "running", NOW);
    const completed = transitionCommand(resumed, "completed", NOW);

    expect(completed.status).toBe("completed");
    expect(completed.lease).toBeUndefined();
  });

  it.each([
    ["queued", "completed"],
    ["leased", "completed"],
    ["running", "expired"],
    ["completed", "running"],
    ["cancelled", "queued"],
  ] as const)("rejects illegal transition %s -> %s", (from, to) => {
    let command = queuedCommand();
    if (from === "leased" || from === "running" || from === "completed") {
      command = acquireCommandLease(
        command,
        "worker-1",
        new Date("2026-11-27T10:00:30.000Z"),
        NOW,
      );
    }
    if (from === "running" || from === "completed") {
      command = transitionCommand(command, "running", NOW);
    }
    if (from === "completed") command = transitionCommand(command, from, NOW);
    if (from === "cancelled") command = transitionCommand(command, from, NOW);

    expect(() => transitionCommand(command, to, NOW)).toThrow(
      "Illegal command transition",
    );
  });

  it("does not lease an expired command", () => {
    expect(() =>
      acquireCommandLease(
        queuedCommand(),
        "worker-1",
        new Date("2026-11-27T10:02:00.000Z"),
        LATER,
      ),
    ).toThrow("expired");
  });

  it("returns a never-started command to queued after lease loss", () => {
    const leased = acquireCommandLease(
      queuedCommand(),
      "worker-1",
      new Date("2026-11-27T10:00:10.000Z"),
      NOW,
    );

    const recovered = recoverCommand(
      leased,
      new Date("2026-11-27T10:00:11.000Z"),
    );
    expect(recovered.status).toBe("queued");
    expect(recovered).not.toHaveProperty("lease");
  });

  it.each(["running", "awaiting_approval"] as const)(
    "moves an interrupted %s command to needs_review",
    (status) => {
      let command = acquireCommandLease(
        queuedCommand(),
        "worker-1",
        new Date("2026-11-27T10:00:10.000Z"),
        NOW,
      );
      command = transitionCommand(command, "running", NOW);
      if (status === "awaiting_approval") {
        command = transitionCommand(command, status, NOW);
      }

      expect(
        recoverCommand(command, new Date("2026-11-27T10:00:11.000Z")),
      ).toEqual(expect.objectContaining({ status: "needs_review" }));
    },
  );

  it("expires a queued command after its deadline", () => {
    expect(
      recoverCommand(queuedCommand(), new Date("2026-11-27T10:01:01.000Z")),
    ).toEqual(expect.objectContaining({ status: "expired" }));
  });

  it("moves a running command past its deadline to needs_review", () => {
    let command = acquireCommandLease(queuedCommand(), "worker-1", LATER, NOW);
    command = transitionCommand(command, "running", NOW);

    expect(
      recoverCommand(command, new Date("2026-11-27T10:01:01.000Z")),
    ).toEqual(expect.objectContaining({ status: "needs_review" }));
  });
});
