import type { AgentAdapter } from "@agentbridge/agent-adapter";

export class AdapterManager {
  readonly #adapters = new Map<string, AgentAdapter>();

  public constructor(adapters: readonly AgentAdapter[]) {
    for (const adapter of adapters) {
      if (this.#adapters.has(adapter.id))
        throw new Error(`Duplicate adapter id: ${adapter.id}`);
      this.#adapters.set(adapter.id, adapter);
    }
  }

  public get(adapterId: string): AgentAdapter {
    const adapter = this.#adapters.get(adapterId);
    if (!adapter) throw new Error(`Unknown adapter: ${adapterId}`);
    return adapter;
  }
}
