import type { TimerScheduler } from "./connection.js";

export interface LeaseClient {
  renew(
    commandId: string,
    leaseToken: string,
    expiresAt: Date,
  ): Promise<boolean>;
}

export class LeaseRenewer {
  readonly #client: LeaseClient;
  readonly #scheduler: TimerScheduler;
  readonly #renewalMs: number;
  readonly #leaseMs: number;
  readonly #clock: () => Date;
  readonly #onLeaseLost: () => void | Promise<void>;
  #timer: object | null = null;
  #commandId: string | null = null;
  #leaseToken: string | null = null;

  constructor(
    client: LeaseClient,
    options: {
      scheduler: TimerScheduler;
      renewalMs: number;
      leaseMs: number;
      clock?: () => Date;
      onLeaseLost: () => void | Promise<void>;
    },
  ) {
    this.#client = client;
    this.#scheduler = options.scheduler;
    this.#renewalMs = options.renewalMs;
    this.#leaseMs = options.leaseMs;
    this.#clock = options.clock ?? (() => new Date());
    this.#onLeaseLost = options.onLeaseLost;
  }

  start(commandId: string, leaseToken: string): void {
    this.stop();
    this.#commandId = commandId;
    this.#leaseToken = leaseToken;
    this.#schedule();
  }

  stop(): void {
    if (this.#timer) this.#scheduler.cancel(this.#timer);
    this.#timer = null;
    this.#commandId = null;
    this.#leaseToken = null;
  }

  isRunning(): boolean {
    return this.#commandId !== null;
  }

  #schedule(): void {
    this.#timer = this.#scheduler.schedule(() => {
      this.#timer = null;
      void this.#renew();
    }, this.#renewalMs);
  }

  async #renew(): Promise<void> {
    const commandId = this.#commandId;
    const leaseToken = this.#leaseToken;
    if (!commandId || !leaseToken) return;
    const expiresAt = new Date(this.#clock().getTime() + this.#leaseMs);
    const renewed = await this.#client
      .renew(commandId, leaseToken, expiresAt)
      .catch(() => false);
    if (commandId !== this.#commandId || leaseToken !== this.#leaseToken)
      return;
    if (renewed) {
      this.#schedule();
      return;
    }
    this.stop();
    await this.#onLeaseLost();
  }
}
