export interface ReplayEvent {
  readonly seq: number;
  readonly type: string;
}

const ACK_PREFIX = "antix:ack:";

export function mergeReplay<T extends ReplayEvent>(
  current: readonly T[],
  replayed: readonly T[],
): T[] {
  const bySequence = new Map<number, T>();
  for (const event of [...current, ...replayed]) {
    if (!Number.isSafeInteger(event.seq) || event.seq < 0) continue;
    bySequence.set(event.seq, event);
  }
  return [...bySequence.values()].sort((left, right) => left.seq - right.seq);
}

export function reconcileReplay<T extends ReplayEvent>(
  current: readonly T[],
  replayed: readonly T[],
): {
  readonly events: readonly T[];
  readonly acknowledgedThrough: number;
  readonly replayAfter: number;
} {
  const events = mergeReplay(current, replayed);
  let acknowledgedThrough = 0;
  for (const event of events) {
    if (event.seq !== acknowledgedThrough + 1) break;
    acknowledgedThrough = event.seq;
  }
  return {
    events,
    acknowledgedThrough,
    replayAfter: acknowledgedThrough,
  };
}

export function writeAcknowledgement(
  sessionId: string,
  sequence: number,
): void {
  if (
    !safeSessionId(sessionId) ||
    !Number.isSafeInteger(sequence) ||
    sequence < 0
  ) {
    throw new Error("Invalid event acknowledgement");
  }
  sessionStorage.setItem(`${ACK_PREFIX}${sessionId}`, String(sequence));
}

export function readAcknowledgement(sessionId: string): number {
  if (!safeSessionId(sessionId)) return 0;
  const stored = sessionStorage.getItem(`${ACK_PREFIX}${sessionId}`);
  if (stored === null || !/^\d+$/u.test(stored)) return 0;
  const sequence = Number(stored);
  return Number.isSafeInteger(sequence) ? sequence : 0;
}

function safeSessionId(value: string): boolean {
  return /^[A-Za-z0-9_-]{1,128}$/u.test(value);
}
