import {
  execFile,
  spawn,
  type ChildProcessWithoutNullStreams,
} from "node:child_process";
import type { Readable, Writable } from "node:stream";
import { promisify } from "node:util";

import type {
  CodexConnection,
  CodexConnectionFactory,
  RpcMessage,
} from "./connection.js";

const execFileAsync = promisify(execFile);

export interface CodexChildProcess {
  readonly stdin: Writable;
  readonly stdout: Readable;
  readonly stderr: Readable;
  on(event: "close", listener: (code: number | null) => void): this;
  on(event: "error", listener: (error: Error) => void): this;
  kill(signal?: NodeJS.Signals): boolean;
}

interface ConnectionOptions {
  readonly maxFrameBytes?: number;
  readonly requestTimeoutMs?: number;
  readonly maxQueuedMessages?: number;
}

export class JsonLineRpcConnection implements CodexConnection {
  readonly incoming: AsyncIterable<RpcMessage>;
  readonly #queue: AsyncQueue<RpcMessage>;
  readonly #pending = new Map<
    number,
    {
      resolve: (value: unknown) => void;
      reject: (error: Error) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  readonly #maxFrameBytes: number;
  readonly #requestTimeoutMs: number;
  #nextId = 1;
  #buffer = Buffer.alloc(0);
  #closed = false;

  constructor(
    private readonly child: CodexChildProcess,
    readonly versionOutput: string,
    options: ConnectionOptions = {},
  ) {
    this.#maxFrameBytes = options.maxFrameBytes ?? 1024 * 1024;
    this.#requestTimeoutMs = options.requestTimeoutMs ?? 30_000;
    this.#queue = new AsyncQueue<RpcMessage>(options.maxQueuedMessages ?? 1024);
    this.incoming = this.#queue;
    child.stdout.on("data", (chunk: Buffer | string) => this.#read(chunk));
    child.stdout.on("error", () =>
      this.#fail(new Error("Codex app-server output failed")),
    );
    child.stdin.on("error", () =>
      this.#fail(new Error("Codex app-server input failed")),
    );
    child.stderr.resume();
    child.on("error", () =>
      this.#fail(new Error("Could not start Codex app-server")),
    );
    child.on("close", () => {
      if (!this.#closed)
        this.#fail(new Error("Codex app-server exited unexpectedly"));
    });
  }

  request(method: string, params: unknown): Promise<unknown> {
    const id = this.#nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#pending.delete(id);
        reject(new Error(`Codex RPC request timed out: ${method}`));
      }, this.#requestTimeoutMs);
      this.#pending.set(id, { resolve, reject, timer });
      this.#write({ id, method, params });
    });
  }

  async notify(method: string, params: unknown): Promise<void> {
    this.#write({ method, params });
  }

  async respond(id: number | string, result: unknown): Promise<void> {
    this.#write({ id, result });
  }

  async close(): Promise<void> {
    if (this.#closed) return;
    this.#closed = true;
    this.#rejectPending(new Error("Codex app-server connection closed"));
    this.#queue.end();
    this.child.kill("SIGTERM");
  }

  #write(value: unknown): void {
    if (this.#closed) throw new Error("Codex app-server connection is closed");
    this.child.stdin.write(`${JSON.stringify(value)}\n`);
  }

  #read(chunk: Buffer | string): void {
    if (this.#closed) return;
    this.#buffer = Buffer.concat([
      this.#buffer,
      Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk),
    ]);
    if (
      this.#buffer.length > this.#maxFrameBytes &&
      !this.#buffer.includes(10)
    ) {
      this.#fail(
        new Error(
          `Codex app-server frame exceeds ${this.#maxFrameBytes} bytes`,
        ),
      );
      return;
    }
    for (;;) {
      const newline = this.#buffer.indexOf(10);
      if (newline < 0) break;
      const frame = this.#buffer.subarray(0, newline);
      this.#buffer = this.#buffer.subarray(newline + 1);
      if (frame.length > this.#maxFrameBytes) {
        this.#fail(
          new Error(
            `Codex app-server frame exceeds ${this.#maxFrameBytes} bytes`,
          ),
        );
        return;
      }
      if (frame.length > 0) this.#handleFrame(frame);
      if (this.#closed) return;
    }
  }

  #handleFrame(frame: Buffer): void {
    let value: unknown;
    try {
      value = JSON.parse(frame.toString("utf8"));
    } catch {
      this.#fail(new Error("Malformed JSON from Codex app-server"));
      return;
    }
    if (!isRecord(value)) {
      this.#fail(new Error("Malformed JSON-RPC message from Codex app-server"));
      return;
    }
    if (
      typeof value.id === "number" &&
      this.#pending.has(value.id) &&
      !("method" in value)
    ) {
      const pending = this.#pending.get(value.id)!;
      this.#pending.delete(value.id);
      clearTimeout(pending.timer);
      if ("error" in value)
        pending.reject(new Error("Codex RPC request failed"));
      else pending.resolve(value.result);
      return;
    }
    if (!this.#queue.push(value as RpcMessage)) {
      this.#fail(new Error("Codex app-server message queue limit exceeded"));
    }
  }

  #fail(error: Error): void {
    if (this.#closed) return;
    this.#closed = true;
    this.#rejectPending(error);
    this.#queue.fail(error);
    this.child.kill("SIGTERM");
  }

  #rejectPending(error: Error): void {
    for (const pending of this.#pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    this.#pending.clear();
  }
}

export class ProcessCodexConnectionFactory implements CodexConnectionFactory {
  constructor(private readonly executable = "codex") {}

  async open(workspacePath: string): Promise<CodexConnection> {
    const { stdout } = await execFileAsync(this.executable, ["--version"], {
      timeout: 10_000,
      maxBuffer: 16 * 1024,
    });
    const child: ChildProcessWithoutNullStreams = spawn(
      this.executable,
      ["app-server", "--stdio"],
      { cwd: workspacePath, stdio: ["pipe", "pipe", "pipe"] },
    );
    return new JsonLineRpcConnection(child, stdout.trim());
  }
}

class AsyncQueue<T> implements AsyncIterable<T>, AsyncIterator<T> {
  readonly #values: T[] = [];
  readonly #waiters: Array<{
    resolve: (value: IteratorResult<T>) => void;
    reject: (error: Error) => void;
  }> = [];
  #ended = false;
  #error: Error | null = null;

  constructor(private readonly maxQueuedItems: number) {}

  [Symbol.asyncIterator](): AsyncIterator<T> {
    return this;
  }

  next(): Promise<IteratorResult<T>> {
    if (this.#values.length > 0)
      return Promise.resolve({ done: false, value: this.#values.shift()! });
    if (this.#error) return Promise.reject(this.#error);
    if (this.#ended) return Promise.resolve({ done: true, value: undefined });
    return new Promise((resolve, reject) =>
      this.#waiters.push({ resolve, reject }),
    );
  }

  push(value: T): boolean {
    const waiter = this.#waiters.shift();
    if (waiter) waiter.resolve({ done: false, value });
    else {
      if (this.#values.length >= this.maxQueuedItems) return false;
      this.#values.push(value);
    }
    return true;
  }

  end(): void {
    this.#ended = true;
    for (const waiter of this.#waiters.splice(0))
      waiter.resolve({ done: true, value: undefined });
  }

  fail(error: Error): void {
    this.#error = error;
    for (const waiter of this.#waiters.splice(0)) waiter.reject(error);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
