export type ExecutionState =
  "claimed" | "started" | "retryable" | "completed" | "needs_review";

export interface ExecutionRecord {
  readonly idempotencyKey: string;
  readonly payloadHash: string;
  readonly state: ExecutionState;
  readonly attempts: number;
  readonly updatedAt: string;
}

export type ClaimResult =
  "execute" | "duplicate" | "in_flight" | "needs_review" | "exhausted";

export class ExecutionGuard {
  readonly #records = new Map<string, ExecutionRecord>();
  readonly #revokedSessions = new Set<string>();
  #isKilled = false;

  static restore(records: readonly ExecutionRecord[]): ExecutionGuard {
    const guard = new ExecutionGuard();
    for (const record of records) {
      validateRecord(record);
      if (guard.#records.has(record.idempotencyKey)) {
        throw new Error("Duplicate execution ledger key");
      }
      guard.#records.set(record.idempotencyKey, { ...record });
    }
    return guard;
  }

  claim(
    idempotencyKey: string,
    payloadHash: string,
    maxAttempts: number,
    now: Date,
    sessionId?: string,
  ): ClaimResult {
    validateClaim(idempotencyKey, payloadHash, maxAttempts, now);
    if (this.#isKilled) throw new Error("Global kill switch is active");
    if (sessionId && this.#revokedSessions.has(sessionId)) {
      throw new Error("Session has been revoked");
    }
    const existing = this.#records.get(idempotencyKey);
    if (!existing) {
      this.#records.set(idempotencyKey, {
        idempotencyKey,
        payloadHash,
        state: "claimed",
        attempts: 1,
        updatedAt: now.toISOString(),
      });
      return "execute";
    }
    if (existing.payloadHash !== payloadHash) {
      throw new Error("idempotency key reused with a different payload");
    }
    if (existing.state === "completed") return "duplicate";
    if (existing.state === "started" || existing.state === "claimed") {
      return "in_flight";
    }
    if (existing.state === "needs_review") return "needs_review";
    if (existing.attempts >= maxAttempts) return "exhausted";
    this.#records.set(idempotencyKey, {
      ...existing,
      state: "claimed",
      attempts: existing.attempts + 1,
      updatedAt: now.toISOString(),
    });
    return "execute";
  }

  markStarted(idempotencyKey: string, now: Date): void {
    this.transition(idempotencyKey, "started", now, ["claimed"]);
  }

  markCompleted(idempotencyKey: string, now: Date): void {
    this.transition(idempotencyKey, "completed", now, ["started"]);
  }

  markSafeToRetry(idempotencyKey: string, now: Date): void {
    this.transition(idempotencyKey, "retryable", now, ["claimed"]);
  }

  recoverInterrupted(now: Date): readonly string[] {
    assertDate(now);
    const recovered: string[] = [];
    for (const [key, record] of this.#records) {
      if (record.state !== "started" && record.state !== "claimed") continue;
      this.#records.set(key, {
        ...record,
        state: record.state === "started" ? "needs_review" : "retryable",
        updatedAt: now.toISOString(),
      });
      if (record.state === "started") recovered.push(key);
    }
    return recovered;
  }

  revokeSession(sessionId: string): void {
    if (sessionId.length === 0) throw new Error("sessionId is required");
    this.#revokedSessions.add(sessionId);
  }

  activateKillSwitch(): void {
    this.#isKilled = true;
  }

  record(idempotencyKey: string): ExecutionRecord | undefined {
    const record = this.#records.get(idempotencyKey);
    return record ? { ...record } : undefined;
  }

  snapshot(): readonly ExecutionRecord[] {
    return [...this.#records.values()].map((record) => ({ ...record }));
  }

  private transition(
    key: string,
    state: ExecutionState,
    now: Date,
    from: readonly ExecutionState[],
  ): void {
    assertDate(now);
    const record = this.#records.get(key);
    if (!record || !from.includes(record.state)) {
      throw new Error(`Illegal execution transition to ${state}`);
    }
    this.#records.set(key, { ...record, state, updatedAt: now.toISOString() });
  }
}

function validateClaim(
  key: string,
  hash: string,
  maxAttempts: number,
  now: Date,
): void {
  if (key.length === 0 || key.length > 128) throw new Error("Invalid key");
  if (hash.length === 0 || hash.length > 256) throw new Error("Invalid hash");
  if (
    !Number.isSafeInteger(maxAttempts) ||
    maxAttempts < 1 ||
    maxAttempts > 10
  ) {
    throw new Error("maxAttempts must be between 1 and 10");
  }
  assertDate(now);
}

function validateRecord(record: ExecutionRecord): void {
  validateClaim(
    record.idempotencyKey,
    record.payloadHash,
    record.attempts,
    new Date(record.updatedAt),
  );
  if (
    !["claimed", "started", "retryable", "completed", "needs_review"].includes(
      record.state,
    )
  ) {
    throw new Error("Invalid execution state");
  }
}

function assertDate(now: Date): void {
  if (Number.isNaN(now.valueOf())) throw new Error("Invalid date");
}
