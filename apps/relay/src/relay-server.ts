import rateLimit from "@fastify/rate-limit";
import { randomBytes } from "node:crypto";

import Fastify, { type FastifyInstance, type FastifyRequest } from "fastify";

// Shared relay application factory for CLI, tests, and hosted runtimes.

import { digestToken, parseBearerToken } from "./auth.js";
import type { Principal, RelayStore } from "./contracts.js";
import { AuthorizationError } from "./memory-store.js";
import { captureRelayException } from "./monitoring.js";
import { registerBlindRelayWebSocket } from "./websocket.js";
import type { RelayFanout } from "./upstash-fanout.js";
import type { RateLimitStoreConstructor } from "./upstash-rate-limit.js";
import type { IdentityVerifier } from "./clerk-identity.js";

declare module "fastify" {
  interface FastifyRequest {
    principal: Principal | null;
  }
}

export interface RelayServerOptions {
  readonly store: RelayStore;
  readonly logger?: boolean;
  readonly logStream?: { write(message: string): void };
  readonly rateLimitMax?: number;
  readonly rateLimitStore?: RateLimitStoreConstructor;
  readonly fanout?: RelayFanout;
  readonly identityVerifier?: IdentityVerifier;
}

const uuidSchema = { type: "string", format: "uuid" } as const;
const sessionBodySchema = {
  type: "object",
  additionalProperties: false,
  required: ["sessionId"],
  properties: { sessionId: uuidSchema },
} as const;
const deviceBodySchema = {
  type: "object",
  additionalProperties: false,
  required: ["deviceId"],
  properties: { deviceId: uuidSchema },
} as const;
const registerDeviceBodySchema = {
  type: "object",
  additionalProperties: false,
  required: ["deviceId", "label", "publicKey"],
  properties: {
    deviceId: uuidSchema,
    label: { type: "string", minLength: 1, maxLength: 120 },
    publicKey: { type: "string", minLength: 32, maxLength: 8192 },
  },
} as const;
const sessionParamsSchema = {
  type: "object",
  required: ["sessionId"],
  properties: { sessionId: uuidSchema },
} as const;
const deviceParamsSchema = {
  type: "object",
  required: ["deviceId"],
  properties: { deviceId: uuidSchema },
} as const;

export async function createRelayServer(
  options: RelayServerOptions,
): Promise<FastifyInstance> {
  const app = Fastify({
    bodyLimit: 256 * 1024,
    logger: options.logger ?? {
      level: "info",
      redact: ["req.headers.authorization", "headers.authorization"],
      serializers: {
        req(request) {
          return { method: request.method, route: request.routeOptions?.url };
        },
        res(reply) {
          return { statusCode: reply.statusCode };
        },
      },
      ...(options.logStream ? { stream: options.logStream } : {}),
    },
  });
  app.decorateRequest("principal", null);

  await app.register(rateLimit, {
    global: true,
    max: options.rateLimitMax ?? 100,
    timeWindow: 60_000,
    keyGenerator: (request) => request.ip,
    ...(options.rateLimitStore ? { store: options.rateLimitStore } : {}),
  });

  app.addHook("onSend", async (request, reply, payload) => {
    void reply
      .header("x-request-id", request.id)
      .header("x-content-type-options", "nosniff")
      .header("x-frame-options", "DENY")
      .header("referrer-policy", "no-referrer")
      .header("cache-control", "no-store");
    return payload;
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof AuthorizationError) {
      void reply
        .code(403)
        .send({ error: { code: "FORBIDDEN", message: "Access denied" } });
      return;
    }
    const failure = error as Error & {
      statusCode?: number;
      validation?: unknown;
    };
    if (failure.statusCode === 401) {
      void reply.code(401).send({
        error: {
          code: "UNAUTHENTICATED",
          message: "Authentication required",
        },
      });
      return;
    }
    if (failure.statusCode === 429) {
      void reply.code(429).send({
        error: { code: "RATE_LIMITED", message: "Too many requests" },
      });
      return;
    }
    if (failure.validation) {
      void reply.code(400).send({
        error: { code: "VALIDATION_ERROR", message: "Invalid request" },
      });
      return;
    }
    request.log.error(
      { event: "relay_request_failed", errorName: failure.name },
      "relay request failed",
    );
    captureRelayException(failure, {
      requestId: request.id,
      route: request.routeOptions?.url ?? "unknown",
    });
    void reply.code(500).send({
      error: { code: "INTERNAL_ERROR", message: "Internal server error" },
    });
  });

  const authenticate = async (request: FastifyRequest): Promise<void> => {
    const token = parseBearerToken(request.headers.authorization);
    const principal = token
      ? await options.store.authenticateToken(digestToken(token))
      : null;
    if (!principal) {
      const error = new Error("Authentication required") as Error & {
        statusCode: number;
      };
      error.statusCode = 401;
      throw error;
    }
    request.principal = principal;
  };

  await registerBlindRelayWebSocket(
    app,
    options.store,
    authenticate,
    options.fanout,
  );

  app.get("/health", async () => ({ status: "ok" }));
  app.get("/ready", async (_request, reply) => {
    if (!(await options.store.isReady())) {
      return reply.code(503).send({ status: "unavailable" });
    }
    return { status: "ready" };
  });

  app.post<{ Body: { deviceId: string; label: string; publicKey: string } }>(
    "/v1/bootstrap/devices",
    { schema: { body: registerDeviceBodySchema } },
    async (request, reply) => {
      if (!options.identityVerifier) {
        return reply.code(503).send({
          error: {
            code: "AUTH_NOT_CONFIGURED",
            message: "Authentication unavailable",
          },
        });
      }
      const sessionToken = parseBearerToken(request.headers.authorization);
      if (!sessionToken) {
        return reply.code(401).send({
          error: {
            code: "UNAUTHENTICATED",
            message: "Authentication required",
          },
        });
      }
      let identity;
      try {
        identity = await options.identityVerifier.verify(sessionToken);
      } catch (error) {
        const reason =
          error instanceof Error &&
          "reason" in error &&
          typeof error.reason === "string" &&
          /^(?:token|jwk)-[a-z-]{1,48}$/u.test(error.reason)
            ? error.reason
            : "verification-failed";
        request.log.warn({ event: "relay_bootstrap_token_rejected", reason });
        return reply.code(401).send({
          error: {
            code: "UNAUTHENTICATED",
            message: "Authentication required",
          },
        });
      }
      const accessToken = randomBytes(48).toString("base64url");
      const expiresAt = new Date(Date.now() + 15 * 60_000);
      await options.store.provisionDevice({
        ...identity,
        ...request.body,
        tokenDigest: digestToken(accessToken),
        tokenExpiresAt: expiresAt,
      });
      return reply.code(201).send({
        deviceId: request.body.deviceId,
        accessToken,
        expiresAt: expiresAt.toISOString(),
      });
    },
  );

  app.post<{ Body: { sessionId: string } }>(
    "/v1/sessions",
    { schema: { body: sessionBodySchema }, preHandler: authenticate },
    async (request, reply) => {
      await options.store.createSession(
        requiredPrincipal(request),
        request.body.sessionId,
      );
      request.log.info(
        { event: "relay_session_created", sessionId: request.body.sessionId },
        "session created",
      );
      return reply.code(201).send({ sessionId: request.body.sessionId });
    },
  );

  app.post<{ Params: { sessionId: string }; Body: { deviceId: string } }>(
    "/v1/sessions/:sessionId/devices",
    {
      schema: { params: sessionParamsSchema, body: deviceBodySchema },
      preHandler: authenticate,
    },
    async (request, reply) => {
      await options.store.addSessionDevice(
        requiredPrincipal(request),
        request.params.sessionId,
        request.body.deviceId,
      );
      return reply.code(204).send();
    },
  );

  app.post<{ Body: { deviceId: string; label: string; publicKey: string } }>(
    "/v1/devices",
    { schema: { body: registerDeviceBodySchema }, preHandler: authenticate },
    async (request, reply) => {
      const principal = requiredPrincipal(request);
      await options.store.registerDevice({
        userId: principal.userId,
        deviceId: request.body.deviceId,
        label: request.body.label,
        publicKey: request.body.publicKey,
        revokedAt: null,
      });
      request.log.info(
        { event: "relay_device_registered", deviceId: request.body.deviceId },
        "device registered",
      );
      return reply.code(201).send({ deviceId: request.body.deviceId });
    },
  );

  app.delete<{ Params: { deviceId: string } }>(
    "/v1/devices/:deviceId",
    { schema: { params: deviceParamsSchema }, preHandler: authenticate },
    async (request, reply) => {
      await options.store.revokeDevice(
        requiredPrincipal(request),
        request.params.deviceId,
        new Date(),
      );
      request.log.info(
        { event: "relay_device_revoked", deviceId: request.params.deviceId },
        "device revoked",
      );
      return reply.code(204).send();
    },
  );

  await app.ready();
  return app;
}

function requiredPrincipal(request: FastifyRequest): Principal {
  if (!request.principal) throw new AuthorizationError();
  return request.principal;
}
