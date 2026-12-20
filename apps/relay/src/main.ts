import { Pool } from "pg";

import { PostgresRelayStore } from "./postgres-store.js";
import { createRelayServer } from "./relay-server.js";
import { initializeRelayMonitoring } from "./monitoring.js";
import { rateLimitStoreFromEnvironment } from "./upstash-rate-limit.js";
import { relayFanoutFromEnvironment } from "./upstash-fanout.js";
import { clerkIdentityVerifierFromEnvironment } from "./clerk-identity.js";

export async function startRelay(
  environment: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  const databaseUrl = environment.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL is required");
  initializeRelayMonitoring(environment);
  const port = parsePort(environment.PORT);
  const host = environment.HOST ?? "127.0.0.1";
  const pool = new Pool({ connectionString: databaseUrl, max: 20 });
  const rateLimitStore = rateLimitStoreFromEnvironment(environment);
  const fanout = relayFanoutFromEnvironment(environment, (error) => {
    console.error({
      event: "relay_fanout_subscription_failed",
      errorName: error.name,
    });
  });
  const identityVerifier = clerkIdentityVerifierFromEnvironment(environment);
  const server = await createRelayServer({
    store: new PostgresRelayStore(pool),
    ...(rateLimitStore ? { rateLimitStore } : {}),
    ...(fanout ? { fanout } : {}),
    ...(identityVerifier ? { identityVerifier } : {}),
  });
  server.addHook("onClose", async () => pool.end());
  await server.listen({ host, port });
}

function parsePort(value: string | undefined): number {
  if (!value) return 3001;
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65_535)
    throw new Error("PORT must be between 1 and 65535");
  return port;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await startRelay();
}
