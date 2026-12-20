export const workerIdentity = {
  connectionDirection: "outbound-only",
  kind: "desktop-worker",
} as const;

export * from "./policy.js";
export * from "./redaction.js";
export * from "./workspace.js";
export * from "./adapter-manager.js";
export * from "./connection.js";
export * from "./execution-guard.js";
export * from "./identity.js";
export * from "./lease.js";
export * from "./local-records.js";
export * from "./worker.js";
export * from "./recovery.js";
export * from "./runtime.js";
export * from "./continuity.js";
