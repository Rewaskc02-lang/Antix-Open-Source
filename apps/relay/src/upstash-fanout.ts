import { randomUUID } from "node:crypto";

import type { EncryptedEventRecord } from "./contracts.js";

export type RelayFanoutListener = (
  event: EncryptedEventRecord,
) => void | Promise<void>;

export interface RelayFanout {
  publish(event: EncryptedEventRecord): Promise<void>;
  subscribe(listener: RelayFanoutListener): () => void;
  close(): Promise<void>;
}

interface UpstashRelayFanoutOptions {
  readonly url: string;
  readonly token: string;
  readonly instanceId?: string;
  readonly request?: typeof fetch;
  readonly onError?: (error: Error) => void;
}

const CHANNEL = "antix:relay-events";

export function createUpstashRelayFanout(
  options: UpstashRelayFanoutOptions,
): RelayFanout {
  const url = options.url.replace(/\/+$/u, "");
  const request = options.request ?? fetch;
  const instanceId = options.instanceId ?? randomUUID();
  const listeners = new Set<RelayFanoutListener>();
  let subscription: AbortController | undefined;
  let closed = false;
  let reconnectTimer: NodeJS.Timeout | undefined;

  return {
    async publish(event) {
      const message = Buffer.from(
        JSON.stringify({ originId: instanceId, event }),
        "utf8",
      ).toString("base64url");
      const response = await request(url, {
        method: "POST",
        headers: headers("application/json"),
        body: JSON.stringify(["PUBLISH", CHANNEL, message]),
        signal: AbortSignal.timeout(2_000),
      });
      if (!response.ok) {
        throw new Error(`Upstash fan-out publish failed (${response.status})`);
      }
      const payload = (await response.json()) as { result?: unknown };
      if (
        typeof payload.result !== "number" ||
        !Number.isInteger(payload.result) ||
        payload.result < 0
      ) {
        throw new Error("Upstash returned an invalid publish response");
      }
    },

    subscribe(listener) {
      listeners.add(listener);
      if (!subscription && !closed) void consume();
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          subscription?.abort();
          subscription = undefined;
          if (reconnectTimer) clearTimeout(reconnectTimer);
          reconnectTimer = undefined;
        }
      };
    },

    async close() {
      closed = true;
      listeners.clear();
      subscription?.abort();
      subscription = undefined;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      reconnectTimer = undefined;
    },
  };

  function headers(accept: string): Record<string, string> {
    return {
      accept,
      authorization: `Bearer ${options.token}`,
      "content-type": "application/json",
    };
  }

  async function consume(): Promise<void> {
    if (closed || listeners.size === 0) return;
    const controller = new AbortController();
    subscription = controller;
    try {
      const response = await request(
        `${url}/subscribe/${encodeURIComponent(CHANNEL)}`,
        {
          method: "POST",
          headers: headers("text/event-stream"),
          signal: controller.signal,
        },
      );
      if (!response.ok || !response.body) {
        throw new Error(
          `Upstash fan-out subscription failed (${response.status})`,
        );
      }
      await parseEventStream(response.body, async (data) => {
        const event = decodeMessage(data, instanceId);
        if (!event) return;
        await Promise.all(
          [...listeners].map(async (listener) => listener(event)),
        );
      });
    } catch (error) {
      if (!controller.signal.aborted) {
        options.onError?.(
          error instanceof Error
            ? error
            : new Error("Upstash fan-out subscription failed"),
        );
      }
    } finally {
      if (subscription === controller) subscription = undefined;
      if (!closed && listeners.size > 0 && !controller.signal.aborted) {
        reconnectTimer = setTimeout(() => void consume(), 1_000);
        reconnectTimer.unref();
      }
    }
  }
}

async function parseEventStream(
  stream: ReadableStream<Uint8Array>,
  onData: (data: string) => Promise<void>,
): Promise<void> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const lines = buffer.split("\n");
    buffer = done ? "" : (lines.pop() ?? "");
    for (const line of lines) {
      if (line.startsWith("data: ")) await onData(line.slice(6).trim());
    }
    if (done) break;
  }
}

function decodeMessage(
  data: string,
  ownInstanceId: string,
): EncryptedEventRecord | undefined {
  const prefix = `message,${CHANNEL},`;
  if (!data.startsWith(prefix)) return undefined;
  try {
    const payload = JSON.parse(
      Buffer.from(data.slice(prefix.length), "base64url").toString("utf8"),
    ) as unknown;
    if (!isRecord(payload) || payload.originId === ownInstanceId)
      return undefined;
    if (
      typeof payload.originId !== "string" ||
      !isEncryptedEvent(payload.event)
    )
      return undefined;
    return { ...payload.event, storedAt: new Date(payload.event.storedAt) };
  } catch {
    return undefined;
  }
}

function isEncryptedEvent(
  value: unknown,
): value is Omit<EncryptedEventRecord, "storedAt"> & { storedAt: string } {
  if (!isRecord(value)) return false;
  return (
    Object.keys(value).every((key) =>
      [
        "sessionId",
        "eventId",
        "senderDeviceId",
        "sequence",
        "keyId",
        "nonce",
        "ciphertext",
        "storedAt",
      ].includes(key),
    ) &&
    isUuid(value.sessionId) &&
    isUuid(value.eventId) &&
    isUuid(value.senderDeviceId) &&
    Number.isSafeInteger(value.sequence) &&
    (value.sequence as number) > 0 &&
    isBoundedString(value.keyId, 1, 128) &&
    isBoundedString(value.nonce, 16, 256) &&
    isBoundedString(value.ciphertext, 1, 349_526) &&
    typeof value.storedAt === "string" &&
    !Number.isNaN(Date.parse(value.storedAt))
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isBoundedString(
  value: unknown,
  minimum: number,
  maximum: number,
): value is string {
  return (
    typeof value === "string" &&
    value.length >= minimum &&
    value.length <= maximum
  );
}

function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(
      value,
    )
  );
}

export function relayFanoutFromEnvironment(
  environment: NodeJS.ProcessEnv,
  onError?: (error: Error) => void,
): RelayFanout | undefined {
  const url = environment.UPSTASH_REDIS_REST_URL;
  const token = environment.UPSTASH_REDIS_REST_TOKEN;
  if (!url && !token) return undefined;
  if (!url) throw new Error("UPSTASH_REDIS_REST_URL is required");
  if (!token) throw new Error("UPSTASH_REDIS_REST_TOKEN is required");
  return createUpstashRelayFanout({
    url,
    token,
    ...(onError ? { onError } : {}),
  });
}
