import { describe, expect, it } from "vitest";

import { CodexEventMapper } from "./event-mapper.js";

describe("CodexEventMapper", () => {
  it("maps streamed messages, terminal output, files, and completion in order", () => {
    const mapper = new CodexEventMapper(
      "session-1",
      () => new Date("2026-11-28T01:00:00.000Z"),
    );
    expect(mapper.started()).toMatchObject({
      sequence: 1,
      type: "session.started",
    });
    expect(
      mapper.map({
        method: "item/agentMessage/delta",
        params: { delta: "hello" },
      }),
    ).toMatchObject({
      sequence: 2,
      type: "assistant.message.delta",
      payload: { text: "hello" },
    });
    expect(
      mapper.map({
        method: "item/commandExecution/outputDelta",
        params: { delta: "ok\n" },
      }),
    ).toMatchObject({
      sequence: 3,
      type: "terminal.output",
      payload: { data: "ok\n" },
    });
    expect(
      mapper.map({
        method: "item/completed",
        params: {
          item: {
            type: "fileChange",
            changes: [
              { path: "/workspace/new.ts", kind: { type: "add" } },
              { path: "/workspace/old.ts", kind: { type: "delete" } },
            ],
          },
        },
      }),
    ).toEqual([
      expect.objectContaining({
        sequence: 4,
        type: "file.changed",
        payload: { path: "/workspace/new.ts", change: "created" },
      }),
      expect.objectContaining({
        sequence: 5,
        type: "file.changed",
        payload: { path: "/workspace/old.ts", change: "deleted" },
      }),
    ]);
    expect(
      mapper.map({
        method: "turn/completed",
        params: { turn: { status: "completed" } },
      }),
    ).toMatchObject({ sequence: 6, type: "session.completed" });
  });

  it("fails closed on malformed output and bounds large deltas", () => {
    const mapper = new CodexEventMapper(
      "session-2",
      () => new Date("2026-11-28T01:00:00.000Z"),
      8,
    );
    expect(() =>
      mapper.map({ method: "item/agentMessage/delta", params: {} }),
    ).toThrow("Malformed Codex notification");
    expect(() =>
      mapper.map({
        method: "item/agentMessage/delta",
        params: { delta: "123456789" },
      }),
    ).toThrow("exceeds 8 bytes");
  });

  it("maps aggregated command output when no streaming delta was emitted", () => {
    const mapper = new CodexEventMapper("session-command");
    mapper.started();
    expect(
      mapper.map({
        method: "item/completed",
        params: {
          item: {
            type: "commandExecution",
            aggregatedOutput: "12345\n",
          },
        },
      }),
    ).toMatchObject({
      type: "terminal.output",
      payload: { stream: "stdout", data: "12345\n" },
    });
  });

  it("bounds total output across individually valid deltas", () => {
    const mapper = new CodexEventMapper(
      "session-total-limit",
      () => new Date(),
      8,
      12,
    );
    mapper.started();
    mapper.map({
      method: "item/agentMessage/delta",
      params: { delta: "12345678" },
    });
    expect(() =>
      mapper.map({
        method: "item/agentMessage/delta",
        params: { delta: "abcde" },
      }),
    ).toThrow("session output exceeds 12 bytes");
  });
});
