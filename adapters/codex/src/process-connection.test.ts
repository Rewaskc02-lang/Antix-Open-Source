import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";

import { describe, expect, it } from "vitest";

import {
  JsonLineRpcConnection,
  type CodexChildProcess,
} from "./process-connection.js";

class FakeChild extends EventEmitter implements CodexChildProcess {
  readonly stdin = new PassThrough();
  readonly stdout = new PassThrough();
  readonly stderr = new PassThrough();
  killed = false;
  kill(): boolean {
    this.killed = true;
    this.emit("close", 0);
    return true;
  }
}

describe("JsonLineRpcConnection", () => {
  it("correlates JSON-RPC responses and streams notifications", async () => {
    const child = new FakeChild();
    const connection = new JsonLineRpcConnection(child, "codex-cli 0.149.0", {
      requestTimeoutMs: 1000,
    });
    const written = new Promise<string>((resolve) =>
      child.stdin.once("data", (data) => resolve(data.toString())),
    );
    const resultPromise = connection.request("initialize", {
      clientInfo: { name: "agentbridge" },
    });
    const request = JSON.parse(await written) as { id: number; method: string };
    expect(request).toMatchObject({ id: 1, method: "initialize" });
    child.stdout.write(
      `${JSON.stringify({ id: request.id, result: { ready: true } })}\n`,
    );
    await expect(resultPromise).resolves.toEqual({ ready: true });

    const iterator = connection.incoming[Symbol.asyncIterator]();
    child.stdout.write(
      `${JSON.stringify({ method: "turn/started", params: { turn: { id: "t" } } })}\n`,
    );
    await expect(iterator.next()).resolves.toMatchObject({
      done: false,
      value: { method: "turn/started" },
    });
    await connection.close();
    expect(child.killed).toBe(true);
  });

  it("rejects malformed and oversized frames without exposing their contents", async () => {
    const malformedChild = new FakeChild();
    const malformed = new JsonLineRpcConnection(
      malformedChild,
      "codex-cli 0.149.0",
    );
    const malformedNext = malformed.incoming[Symbol.asyncIterator]().next();
    malformedChild.stdout.write("not-json\n");
    await expect(malformedNext).rejects.toThrow(
      "Malformed JSON from Codex app-server",
    );

    const largeChild = new FakeChild();
    const large = new JsonLineRpcConnection(largeChild, "codex-cli 0.149.0", {
      maxFrameBytes: 32,
    });
    const largeNext = large.incoming[Symbol.asyncIterator]().next();
    largeChild.stdout.write(
      `${JSON.stringify({ method: "x", params: { canary: "DO_NOT_LEAK_THIS" } })}\n`,
    );
    await expect(largeNext).rejects.toThrow(
      "Codex app-server frame exceeds 32 bytes",
    );
    await expect(largeNext).rejects.not.toThrow("DO_NOT_LEAK_THIS");
  });

  it("closes when the bounded incoming queue is overwhelmed", async () => {
    const child = new FakeChild();
    const connection = new JsonLineRpcConnection(child, "codex-cli 0.149.0", {
      maxQueuedMessages: 1,
    });
    child.stdout.write(`${JSON.stringify({ method: "first", params: {} })}\n`);
    child.stdout.write(`${JSON.stringify({ method: "second", params: {} })}\n`);
    const iterator = connection.incoming[Symbol.asyncIterator]();
    await expect(iterator.next()).resolves.toMatchObject({
      value: { method: "first" },
    });
    await expect(iterator.next()).rejects.toThrow("message queue limit");
    expect(child.killed).toBe(true);
  });
});
