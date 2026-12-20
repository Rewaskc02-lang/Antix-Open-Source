import WebSocket from "ws";

export interface TimerScheduler {
  schedule(callback: () => void, delayMs: number): object;
  cancel(handle: object): void;
}

export interface RelayChannel {
  send(message: string): void;
  close(): void;
  onMessage(listener: (message: string) => void): void;
  onClose(listener: () => void): void;
}

export interface RelayConnector {
  connect(): Promise<RelayChannel>;
}

export interface RelayHealth {
  state: "connecting" | "connected" | "disconnected" | "stopped";
  reconnectAttempts: number;
  lastHeartbeatAt?: string;
}

const defaultScheduler: TimerScheduler = {
  schedule(callback, delayMs) {
    return setTimeout(callback, delayMs);
  },
  cancel(handle) {
    clearTimeout(handle as ReturnType<typeof setTimeout>);
  },
};

export function reconnectDelay(attempt: number): number {
  return Math.min(1_000 * 2 ** Math.max(0, attempt), 60_000);
}

export class RelayConnectionManager {
  readonly #connector: RelayConnector;
  readonly #scheduler: TimerScheduler;
  readonly #heartbeatMs: number;
  readonly #clock: () => Date;
  #channel: RelayChannel | null = null;
  #timer: object | null = null;
  #health: RelayHealth = { state: "stopped", reconnectAttempts: 0 };
  #stopped = true;

  constructor(
    connector: RelayConnector,
    options: {
      scheduler?: TimerScheduler;
      heartbeatMs?: number;
      clock?: () => Date;
    } = {},
  ) {
    this.#connector = connector;
    this.#scheduler = options.scheduler ?? defaultScheduler;
    this.#heartbeatMs = options.heartbeatMs ?? 20_000;
    this.#clock = options.clock ?? (() => new Date());
  }

  async start(): Promise<void> {
    if (!this.#stopped) return;
    this.#stopped = false;
    await this.#connect();
  }

  stop(): void {
    this.#stopped = true;
    this.#clearTimer();
    const channel = this.#channel;
    this.#channel = null;
    this.#health = { ...this.#health, state: "stopped" };
    channel?.close();
  }

  health(): RelayHealth {
    return { ...this.#health };
  }

  #scheduleHeartbeat(): void {
    this.#clearTimer();
    this.#timer = this.#scheduler.schedule(() => {
      this.#timer = null;
      if (this.#stopped || !this.#channel) return;
      this.#channel.send(JSON.stringify({ type: "ping" }));
      this.#scheduleHeartbeat();
    }, this.#heartbeatMs);
  }

  #scheduleReconnect(): void {
    this.#clearTimer();
    const attempt = this.#health.reconnectAttempts;
    this.#timer = this.#scheduler.schedule(() => {
      this.#timer = null;
      this.#health = { ...this.#health, reconnectAttempts: attempt + 1 };
      void this.#connect();
    }, reconnectDelay(attempt));
  }

  async #connect(): Promise<void> {
    if (this.#stopped) return;
    this.#health = { ...this.#health, state: "connecting" };
    try {
      const channel = await this.#connector.connect();
      if (this.#stopped) {
        channel.close();
        return;
      }
      this.#channel = channel;
      this.#health = { ...this.#health, state: "connected" };
      channel.onMessage((message) => {
        try {
          const value = JSON.parse(message) as { type?: unknown };
          if (value.type === "pong") {
            this.#health = {
              ...this.#health,
              lastHeartbeatAt: this.#clock().toISOString(),
            };
          }
        } catch {
          // Invalid relay messages are ignored at this transport boundary.
        }
      });
      channel.onClose(() => this.#handleClose(channel));
      this.#scheduleHeartbeat();
    } catch {
      this.#channel = null;
      this.#health = { ...this.#health, state: "disconnected" };
      this.#scheduleReconnect();
    }
  }

  #handleClose(channel: RelayChannel): void {
    if (channel !== this.#channel) return;
    this.#channel = null;
    this.#clearTimer();
    if (this.#stopped) return;
    this.#health = { ...this.#health, state: "disconnected" };
    this.#scheduleReconnect();
  }

  #clearTimer(): void {
    if (!this.#timer) return;
    this.#scheduler.cancel(this.#timer);
    this.#timer = null;
  }
}

class WebSocketRelayChannel implements RelayChannel {
  readonly #socket: WebSocket;
  constructor(socket: WebSocket) {
    this.#socket = socket;
  }
  send(message: string): void {
    this.#socket.send(message);
  }
  close(): void {
    this.#socket.close();
  }
  onMessage(listener: (message: string) => void): void {
    this.#socket.on("message", (data) => listener(data.toString()));
  }
  onClose(listener: () => void): void {
    this.#socket.on("close", listener);
  }
}

export class NodeRelayConnector implements RelayConnector {
  readonly #url: URL;
  readonly #accessToken: string;

  constructor(url: string, accessToken: string) {
    this.#url = new URL(url);
    this.#accessToken = accessToken;
    const localHost = ["localhost", "127.0.0.1", "[::1]"].includes(
      this.#url.hostname,
    );
    if (
      this.#url.protocol !== "wss:" &&
      !(this.#url.protocol === "ws:" && localHost)
    ) {
      throw new Error(
        "Relay connections require wss; ws is allowed only for local development",
      );
    }
  }

  connect(): Promise<RelayChannel> {
    return new Promise((resolve, reject) => {
      const socket = new WebSocket(this.#url, {
        headers: { Authorization: `Bearer ${this.#accessToken}` },
      });
      const onError = (error: Error) => reject(error);
      socket.once("error", onError);
      socket.once("open", () => {
        socket.off("error", onError);
        socket.on("error", () => socket.close());
        resolve(new WebSocketRelayChannel(socket));
      });
    });
  }
}
