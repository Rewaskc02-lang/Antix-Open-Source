import { SessionCipher } from "./session.js";
import { base64UrlDecode } from "./encoding.js";

export interface LivePair {
  browser: string;
  mac: string;
  commands: string;
  results: string;
  key: string;
}

export class RelayHttpError extends Error {
  constructor(readonly status: number) {
    super(`Relay returned HTTP ${status}`);
  }
}

export async function retryLiveFrame<T>(
  attempt: () => Promise<T>,
  wait: (ms: number) => Promise<unknown> = (ms) =>
    new Promise((resolve) => setTimeout(resolve, ms)),
): Promise<T> {
  for (const delay of [500, 1500, 3500]) {
    try {
      return await attempt();
    } catch (error) {
      if (
        !(error instanceof TypeError) &&
        !(error instanceof DOMException && error.name === "TimeoutError") &&
        !(
          error instanceof RelayHttpError &&
          (error.status === 429 || error.status >= 500)
        )
      )
        throw error;
      await wait(delay);
    }
  }
  return attempt();
}

export async function openLiveChannel(
  pair: LivePair,
  role: "browser" | "mac",
  post: (frame: object) => Promise<unknown>,
) {
  const ids = [pair.browser, pair.mac, pair.commands, pair.results];
  if (
    ids.some(
      (id) =>
        typeof id !== "string" ||
        !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/iu.test(id),
    ) ||
    new Set(ids).size !== 4 ||
    !/^[A-Za-z0-9_-]{43}$/u.test(pair.key)
  )
    throw new Error("Invalid pairing code");
  const key = await crypto.subtle.importKey(
    "raw",
    base64UrlDecode(pair.key),
    "AES-GCM",
    false,
    ["encrypt", "decrypt"],
  );
  const peer = role === "browser" ? "mac" : "browser";
  const outbound = role === "browser" ? pair.commands : pair.results;
  const inbound = role === "browser" ? pair.results : pair.commands;
  const cipher = (sessionId: string) =>
    new SessionCipher({
      sessionId,
      keyId: "live-v1",
      key,
      localDeviceId: pair[role],
      expectedPeerDeviceId: pair[peer],
    });
  const writer = cipher(outbound),
    reader = cipher(inbound);
  let cursor = 0;
  let sent: Promise<void> = Promise.resolve();
  async function send(message: unknown) {
    const {
      version: _version,
      senderDeviceId: _sender,
      ...frame
    } = await writer.encrypt(message);
    void _version;
    void _sender;
    const append = {
      type: "event.append",
      eventId: crypto.randomUUID(),
      ...frame,
    };
    await retryLiveFrame(() => post(append));
  }
  return {
    send(message: unknown) {
      const pending = sent.then(() => send(message));
      sent = pending.catch(() => undefined);
      return pending;
    },
    async receive() {
      const reply = (await post({
        type: "event.replay",
        sessionId: inbound,
        afterSequence: cursor,
      })) as {
        events: Array<{
          sequence: number;
          senderDeviceId: string;
          nonce: string;
          ciphertext: string;
          keyId: string;
          sessionId: string;
        }>;
      };
      const messages: unknown[] = [];
      for (const event of reply.events) {
        const {
          sequence,
          senderDeviceId,
          nonce,
          ciphertext,
          keyId,
          sessionId,
        } = event;
        if (senderDeviceId === pair[peer])
          messages.push(
            await reader.decrypt({
              sequence,
              senderDeviceId,
              nonce,
              ciphertext,
              keyId,
              sessionId,
              version: "1",
            }),
          );
        cursor = event.sequence;
      }
      return messages;
    },
  };
}
