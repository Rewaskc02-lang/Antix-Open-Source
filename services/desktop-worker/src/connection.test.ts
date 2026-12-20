import { describe, expect, it } from "vitest";

import {
  RelayConnectionManager,
  NodeRelayConnector,
  reconnectDelay,
  type RelayChannel,
  type RelayConnector,
  type TimerScheduler,
} from "./connection.js";

class ManualScheduler implements TimerScheduler {
  readonly tasks: Array<{
    active: boolean;
    callback: () => void;
    delayMs: number;
  }> = [];

  schedule(callback: () => void, delayMs: number): object {
    const task = { active: true, callback, delayMs };
    this.tasks.push(task);
    return task;
  }

  cancel(handle: object): void {
    (handle as { active: boolean }).active = false;
  }

  async runNext(): Promise<void> {
    const task = this.tasks.find(({ active }) => active);
    if (!task) throw new Error("No scheduled task");
    task.active = false;
    task.callback();
    await Promise.resolve();
  }
}

class FakeChannel implements RelayChannel {
  readonly sent: string[] = [];
  #messageListeners: Array<(message: string) => void> = [];
  #closeListeners: Array<() => void> = [];

  send(message: string): void {
    this.sent.push(message);
  }
  close(): void {
    this.disconnect();
  }
  onMessage(listener: (message: string) => void): void {
    this.#messageListeners.push(listener);
  }
  onClose(listener: () => void): void {
    this.#closeListeners.push(listener);
  }
  receive(message: object): void {
    for (const listener of this.#messageListeners)
      listener(JSON.stringify(message));
  }
  disconnect(): void {
    for (const listener of this.#closeListeners.splice(0)) listener();
  }
}

describe("RelayConnectionManager", () => {
  it("connects outbound, sends heartbeats, reports health, and reconnects after loss", async () => {
    const scheduler = new ManualScheduler();
    const channels = [new FakeChannel(), new FakeChannel()];
    let connectionIndex = 0;
    const connector: RelayConnector = {
      connect: async () => channels[connectionIndex++]!,
    };
    const manager = new RelayConnectionManager(connector, {
      scheduler,
      heartbeatMs: 10_000,
      clock: () => new Date("2026-11-28T00:00:00.000Z"),
    });

    await manager.start();
    expect(manager.health()).toMatchObject({
      state: "connected",
      reconnectAttempts: 0,
    });
    await scheduler.runNext();
    expect(JSON.parse(channels[0]!.sent[0]!)).toEqual({ type: "ping" });
    channels[0]!.receive({ type: "pong" });
    expect(manager.health().lastHeartbeatAt).toBe("2026-11-28T00:00:00.000Z");

    channels[0]!.disconnect();
    expect(manager.health().state).toBe("disconnected");
    await scheduler.runNext();
    expect(manager.health()).toMatchObject({
      state: "connected",
      reconnectAttempts: 1,
    });
    expect(connectionIndex).toBe(2);
    manager.stop();
  });

  it("uses bounded exponential reconnect delays", () => {
    expect([0, 1, 2, 8, 20].map(reconnectDelay)).toEqual([
      1_000, 2_000, 4_000, 60_000, 60_000,
    ]);
  });

  it("requires encrypted relay transport except on loopback", () => {
    expect(
      () => new NodeRelayConnector("ws://relay.example.test", "token"),
    ).toThrow("require wss");
    expect(
      () => new NodeRelayConnector("https://relay.example.test", "token"),
    ).toThrow("require wss");
    expect(
      () => new NodeRelayConnector("wss://relay.example.test", "token"),
    ).not.toThrow();
    expect(
      () => new NodeRelayConnector("ws://127.0.0.1:3000", "token"),
    ).not.toThrow();
  });
});
