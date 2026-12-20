import { Pool } from "pg";

import { clerkIdentityVerifierFromEnvironment } from "./clerk-identity.js";
import { PostgresRelayStore } from "./postgres-store.js";
import { createRelayServer } from "./relay-server.js";
import { initializeRelayMonitoring } from "./monitoring.js";
import { rateLimitStoreFromEnvironment } from "./upstash-rate-limit.js";
import { relayFanoutFromEnvironment } from "./upstash-fanout.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required");
initializeRelayMonitoring(process.env);

const pool = new Pool({ connectionString: databaseUrl, max: 20 });
const rateLimitStore = rateLimitStoreFromEnvironment(process.env);
const identityVerifier = clerkIdentityVerifierFromEnvironment(process.env);
const fanout = relayFanoutFromEnvironment(process.env, (error) => {
  console.warn({
    event: "relay_fanout_subscription_failed",
    errorName: error.name,
  });
});
const app = await createRelayServer({
  store: new PostgresRelayStore(pool),
  ...(identityVerifier ? { identityVerifier } : {}),
  ...(rateLimitStore ? { rateLimitStore } : {}),
  ...(fanout ? { fanout } : {}),
});
app.addHook("onClose", async () => pool.end());

// Vercel's process launcher discovers the app through its listening socket.
const host = process.env.HOST ?? "0.0.0.0";
const port = Number(process.env.PORT ?? 3000);
console.info({ event: "relay_host_starting", host, port });
void app
  .listen({ host, port })
  .then(() => console.info({ event: "relay_host_listening", host, port }))
  .catch((error: unknown) => {
    console.error({ event: "relay_host_failed", error });
    process.exitCode = 1;
  });

export default app.server;
