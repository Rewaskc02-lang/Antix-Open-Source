import type { EventEnvelope } from "@agentbridge/protocol";

export const ADAPTER_CAPABILITIES = [
  "streaming",
  "approvals",
  "file_changes",
  "terminal_output",
  "cancellation",
] as const;

export type AdapterCapability = (typeof ADAPTER_CAPABILITIES)[number];
export type ApprovalDecision = "approved" | "rejected";

export interface StartSessionRequest {
  sessionId: string;
  prompt: string;
  workspacePath: string;
}

export interface AgentSession {
  readonly events: AsyncIterable<EventEnvelope>;
  resolveApproval(
    approvalId: string,
    decision: ApprovalDecision,
  ): Promise<void>;
  cancel(reason: string): Promise<void>;
}

export interface AgentAdapter {
  readonly id: string;
  readonly capabilities: CapabilityRegistry;
  startSession(request: StartSessionRequest): Promise<AgentSession>;
}

export class UnsupportedCapabilityError extends Error {
  constructor(readonly capability: AdapterCapability) {
    super(`Adapter does not support capability: ${capability}`);
    this.name = "UnsupportedCapabilityError";
  }
}

export class CapabilityRegistry {
  readonly #capabilities: ReadonlySet<AdapterCapability>;

  constructor(capabilities: readonly AdapterCapability[]) {
    if (new Set(capabilities).size !== capabilities.length) {
      throw new Error("Duplicate adapter capability declaration");
    }
    this.#capabilities = new Set(capabilities);
  }

  supports(capability: AdapterCapability): boolean {
    return this.#capabilities.has(capability);
  }

  require(capability: AdapterCapability): void {
    if (!this.supports(capability)) {
      throw new UnsupportedCapabilityError(capability);
    }
  }

  list(): readonly AdapterCapability[] {
    return ADAPTER_CAPABILITIES.filter((capability) =>
      this.supports(capability),
    );
  }
}
