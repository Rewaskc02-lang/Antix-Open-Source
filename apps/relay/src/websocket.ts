import websocket from "@fastify/websocket";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { WebSocket } from "ws";

import {
  MAX_ENCRYPTED_FRAME_BYTES,
  type EncryptedEventInput,
  type Principal,
  type RelayStore,
} from "./contracts.js";
import { AuthorizationError } from "./memory-store.js";
import type { RelayFanout } from "./upstash-fanout.js";

interface Connection {
  readonly socket: WebSocket;
  readonly principal: Principal;
  readonly log: FastifyRequest["log"];
}

interface AppendFrame extends EncryptedEventInput {
  readonly type: "event.append";
}

interface ReplayFrame {
  readonly type: "event.replay";
  readonly sessionId: string;
  readonly afterSequence: number;
}

export async function registerBlindRelayWebSocket(
  app: FastifyInstance,
  store: RelayStore,
  authenticate: (request: FastifyRequest) => Promise<void>,
  fanout?: RelayFanout,
): Promise<void> {
  await app.register(websocket, {
    options: {
      maxPayload: MAX_ENCRYPTED_FRAME_BYTES,
      perMessageDeflate: false,
    },
  });

  const connections = new Set<Connection>();
  app.post(
    "/v1/frames",
    { preHandler: authenticate },
    async (request, reply) => {
      const principal = request.principal;
      if (!principal) throw new AuthorizationError();
      const frame = request.body;
      if (isReplayFrame(frame)) {
        return {
          type: "event.replay",
          sessionId: frame.sessionId,
          events: await store.replayEvents(
            principal,
            frame.sessionId,
            frame.afterSequence,
          ),
        };
      }
      if (!isAppendFrame(frame))
        return reply.code(400).send({ code: "INVALID_FRAME" });
      const { sessionId, eventId, sequence, keyId, nonce, ciphertext } = frame;
      const event = { sessionId, eventId, sequence, keyId, nonce, ciphertext };
      const result = await store.appendEvent(principal, event);
      if (result.inserted) {
        await deliverToConnections(store, connections, result.event);
        await fanout
          ?.publish(result.event)
          .catch(() =>
            request.log.warn("Fan-out unavailable; event persisted for replay"),
          );
      }
      return {
        type: "event.ack",
        sessionId: event.sessionId,
        eventId: event.eventId,
        sequence: event.sequence,
      };
    },
  );
  const unsubscribe = fanout?.subscribe(async (event) => {
    await deliverToConnections(store, connections, event);
  });
  app.addHook("onClose", async () => {
    for (const connection of connections) connection.socket.terminate();
    connections.clear();
    unsubscribe?.();
    await fanout?.close();
  });
  app.get(
    "/v1/ws",
    { websocket: true, preHandler: authenticate },
    (socket, request) => {
      const principal = request.principal;
      if (!principal) {
        socket.close(1008, "authentication required");
        return;
      }
      const connection = { socket, principal, log: request.log };
      connections.add(connection);

      const heartbeat = setInterval(() => {
        if (socket.readyState === socket.OPEN) socket.ping();
      }, 30_000);
      heartbeat.unref();

      socket.on("close", () => {
        clearInterval(heartbeat);
        connections.delete(connection);
      });

      socket.on("message", (data) => {
        void handleMessage(
          store,
          connections,
          connection,
          String(data),
          fanout,
        );
      });
    },
  );
}

async function handleMessage(
  store: RelayStore,
  connections: ReadonlySet<Connection>,
  sender: Connection,
  raw: string,
  fanout?: RelayFanout,
): Promise<void> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    send(sender.socket, { type: "error", code: "INVALID_FRAME" });
    return;
  }

  try {
    if (isAppendFrame(parsed)) {
      const event: EncryptedEventInput = {
        sessionId: parsed.sessionId,
        eventId: parsed.eventId,
        sequence: parsed.sequence,
        keyId: parsed.keyId,
        nonce: parsed.nonce,
        ciphertext: parsed.ciphertext,
      };
      const result = await store.appendEvent(sender.principal, event);
      send(sender.socket, {
        type: "event.ack",
        sessionId: event.sessionId,
        eventId: event.eventId,
        sequence: event.sequence,
      });
      if (result.inserted) {
        await deliverToConnections(store, connections, result.event, sender);
        try {
          await fanout?.publish(result.event);
        } catch (error) {
          sender.log.warn(
            {
              event: "relay_fanout_publish_failed",
              errorName: error instanceof Error ? error.name : "UnknownError",
            },
            "relay fan-out publish failed; clients can recover with replay",
          );
        }
      }
      return;
    }

    if (isReplayFrame(parsed)) {
      const events = await store.replayEvents(
        sender.principal,
        parsed.sessionId,
        parsed.afterSequence,
      );
      send(sender.socket, {
        type: "event.replay",
        sessionId: parsed.sessionId,
        events,
      });
      return;
    }

    if (isRecord(parsed) && parsed.type === "ping") {
      send(sender.socket, { type: "pong" });
      return;
    }
  } catch (error) {
    if (error instanceof AuthorizationError) {
      sender.log.warn(
        { event: "relay_websocket_access_denied" },
        "websocket access denied",
      );
      send(sender.socket, { type: "error", code: "FORBIDDEN" });
      return;
    }
    sender.log.error(
      {
        event: "relay_websocket_operation_failed",
        errorName: error instanceof Error ? error.name : "UnknownError",
      },
      "websocket operation failed",
    );
    send(sender.socket, { type: "error", code: "INTERNAL_ERROR" });
    return;
  }

  send(sender.socket, { type: "error", code: "INVALID_FRAME" });
}

async function deliverToConnections(
  store: RelayStore,
  connections: ReadonlySet<Connection>,
  event: EncryptedEventInput & {
    readonly senderDeviceId: string;
    readonly storedAt: Date;
  },
  excluded?: Connection,
): Promise<void> {
  await Promise.all(
    [...connections]
      .filter((connection) => connection !== excluded)
      .map(async (connection) => {
        if (
          await store.isSessionMember(connection.principal, event.sessionId)
        ) {
          send(connection.socket, { type: "event.deliver", event });
        }
      }),
  );
}

function isAppendFrame(value: unknown): value is AppendFrame {
  if (!isRecord(value)) return false;
  const allowed = new Set([
    "type",
    "sessionId",
    "eventId",
    "sequence",
    "keyId",
    "nonce",
    "ciphertext",
  ]);
  if (Object.keys(value).some((key) => !allowed.has(key))) return false;
  return (
    value.type === "event.append" &&
    isUuid(value.sessionId) &&
    isUuid(value.eventId) &&
    Number.isSafeInteger(value.sequence) &&
    (value.sequence as number) > 0 &&
    isBoundedString(value.keyId, 1, 128) &&
    isBoundedString(value.nonce, 16, 256) &&
    isBoundedString(value.ciphertext, 1, 349_526)
  );
}

function isReplayFrame(value: unknown): value is ReplayFrame {
  if (!isRecord(value)) return false;
  return (
    Object.keys(value).every((key) =>
      ["type", "sessionId", "afterSequence"].includes(key),
    ) &&
    value.type === "event.replay" &&
    isUuid(value.sessionId) &&
    Number.isSafeInteger(value.afterSequence) &&
    (value.afterSequence as number) >= 0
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

function send(socket: WebSocket, frame: object): void {
  if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(frame));
}
