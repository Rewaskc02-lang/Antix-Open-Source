import { describe, expect, it } from "vitest";

import { LeaseRenewer, type LeaseClient } from "./lease.js";
import type { TimerScheduler } from "./connection.js";

class ManualScheduler implements TimerScheduler {
  callback: (() => void) | null = null;
  schedule(callback: () => void): object {
    this.callback = callback;
    return {};
  }
  cancel(): void {
    this.callback = null;
  }
  async tick(): Promise<void> {
    const callback = this.callback;
    if (!callback) throw new Error("No renewal scheduled");
    this.callback = null;
    callback();
    await Promise.resolve();
    await Promise.resolve();
  }
}

describe("LeaseRenewer", () => {
  it("renews a live lease and stops immediately when ownership is lost", async () => {
    const scheduler = new ManualScheduler();
    const outcomes = [true, false];
    const renewals: string[] = [];
    const client: LeaseClient = {
      async renew(commandId) {
        renewals.push(commandId);
        return outcomes.shift() ?? false;
      },
    };
    let leaseLost = false;
    const renewer = new LeaseRenewer(client, {
      scheduler,
      renewalMs: 10_000,
      leaseMs: 30_000,
      clock: () => new Date("2026-11-28T00:00:00.000Z"),
      onLeaseLost: async () => {
        leaseLost = true;
      },
    });

    renewer.start("command-1", "lease-token-1");
    await scheduler.tick();
    expect(renewals).toEqual(["command-1"]);
    expect(leaseLost).toBe(false);
    await scheduler.tick();
    expect(leaseLost).toBe(true);
    expect(renewer.isRunning()).toBe(false);
  });
});
