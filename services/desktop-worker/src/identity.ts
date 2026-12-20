import type { DeviceIdentity, DeviceIdentityStore } from "@agentbridge/crypto";

/** Initializes or loads the worker identity while private keys remain in the secure backend. */
export class WorkerIdentity {
  readonly #store: DeviceIdentityStore;
  readonly #label: string;

  constructor(store: DeviceIdentityStore, label = "agentbridge-macos-worker") {
    this.#store = store;
    this.#label = label;
  }

  async initialize(): Promise<DeviceIdentity> {
    return (
      (await this.#store.load(this.#label)) ?? this.#store.create(this.#label)
    );
  }
}
