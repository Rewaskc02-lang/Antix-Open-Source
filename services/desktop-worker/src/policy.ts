export type PolicyDecision = "allow" | "ask" | "deny";
export type Operation =
  | { readonly kind: "read"; readonly target: string }
  | { readonly kind: "write"; readonly target: string }
  | { readonly kind: "command"; readonly command: string }
  | { readonly kind: "network"; readonly target: string };

export interface PolicyRule {
  readonly decision: PolicyDecision;
  readonly kinds: readonly Operation["kind"][];
}

export interface PolicyResult {
  readonly decision: PolicyDecision;
  readonly reason: string;
}

const destructiveCommand =
  /(?:^|\s)(?:sudo|mkfs(?:\.\w+)?|shutdown|reboot)(?:\s|$)|\brm\s+(?:-[a-z]*r[a-z]*f|-rf|-fr)\b|\bgit\s+(?:reset\s+--hard|clean\s+-[a-z]*f)|\bchmod\s+-R\b|\bdd\s+if=/iu;
const networkCommand =
  /(?:^|\s)(?:curl|wget|ssh|scp|sftp|nc|ncat|telnet)(?:\s|$)/iu;

export class LocalPolicyEngine {
  #emergencyStopReason: string | null = null;

  public constructor(private readonly rules: readonly PolicyRule[] = []) {}

  public activateEmergencyStop(reason: string): void {
    if (reason.trim().length === 0)
      throw new Error("Emergency stop reason is required");
    this.#emergencyStopReason = reason;
  }

  public clearEmergencyStop(): void {
    this.#emergencyStopReason = null;
  }

  public evaluate(operation: Operation): PolicyResult {
    if (this.#emergencyStopReason) {
      return {
        decision: "deny",
        reason: `Emergency stop is active: ${this.#emergencyStopReason}`,
      };
    }
    if (
      operation.kind === "command" &&
      destructiveCommand.test(operation.command)
    ) {
      return {
        decision: "deny",
        reason: "Command matches a destructive pattern",
      };
    }
    if (
      operation.kind === "network" ||
      (operation.kind === "command" && networkCommand.test(operation.command))
    ) {
      return {
        decision: "deny",
        reason: "Network access is disabled by the local default policy",
      };
    }

    for (const decision of ["deny", "ask", "allow"] as const) {
      if (
        this.rules.some(
          (rule) =>
            rule.decision === decision && rule.kinds.includes(operation.kind),
        )
      ) {
        return { decision, reason: `Matched local ${decision} rule` };
      }
    }

    if (operation.kind === "read")
      return {
        decision: "allow",
        reason: "Read inside an allowlisted workspace",
      };
    return { decision: "ask", reason: "Local approval is required" };
  }
}
