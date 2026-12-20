export type PushEventType =
  "approval_needed" | "command_completed" | "command_error";

export interface SafeNotification {
  readonly title: string;
  readonly body: string;
  readonly sessionId: string;
}

export function parsePushPayload(value: unknown): SafeNotification {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Invalid push payload");
  }
  const payload = value as Record<string, unknown>;
  if (
    Object.keys(payload).sort().join(",") !== "sessionId,type" ||
    !isEventType(payload.type) ||
    typeof payload.sessionId !== "string" ||
    !/^[A-Za-z0-9_-]{1,128}$/u.test(payload.sessionId)
  ) {
    throw new Error("Invalid push payload");
  }
  return {
    title:
      payload.type === "approval_needed"
        ? "Antix needs your decision"
        : payload.type === "command_completed"
          ? "Antix task finished"
          : "Antix task needs attention",
    body: "Open Antix to review it securely.",
    sessionId: payload.sessionId,
  };
}

export function sessionPath(sessionId: string): string {
  if (!/^[A-Za-z0-9_-]{1,128}$/u.test(sessionId)) {
    throw new Error("Invalid session identifier");
  }
  return `/?session=${encodeURIComponent(sessionId)}`;
}

function isEventType(value: unknown): value is PushEventType {
  return ["approval_needed", "command_completed", "command_error"].includes(
    String(value),
  );
}
