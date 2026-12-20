import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, readFile, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import {
  CodexAdapter,
  ProcessCodexConnectionFactory,
} from "../adapters/codex/dist/index.js";
import * as mac from "../services/desktop-worker/dist/index.js";
import {
  openLiveChannel,
  RelayHttpError,
} from "../packages/crypto/dist/index.js";
import { authorizeMac } from "./authorize-mac.mjs";

const [workspaceArg, browserArg] = process.argv.slice(2);
if (!workspaceArg)
  throw new Error("Usage: node scripts/live-worker.mjs /absolute/workspace");
let browser = browserArg;
const workspace = await realpath(workspaceArg);
const origin = new URL(process.env.ANTIX_ORIGIN ?? "http://127.0.0.1:3001");
if (
  origin.protocol !== "https:" &&
  !(origin.protocol === "http:" && origin.hostname === "127.0.0.1")
)
  throw new Error("HTTPS required");
let macId = process.env.ANTIX_MAC_DEVICE_ID;
let accessToken = process.env.ANTIX_MAC_ACCESS_TOKEN;
let publicKey;
let renewal;
async function post(path, body, token = accessToken) {
  const response = await fetch(new URL(path, origin), {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
    headers: {
      authorization: "Bearer " + token,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new RelayHttpError(response.status);
  if (response.status !== 204) return response.json();
}
if (!macId || !accessToken) {
  const keys = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign", "verify"],
  );
  macId = randomUUID();
  publicKey = JSON.stringify(
    await crypto.subtle.exportKey("jwk", keys.publicKey),
  );
  if (process.env.ANTIX_CLERK_SESSION_TOKEN && browser) {
    const provisioned = await post(
      "/v1/bootstrap/devices",
      {
        deviceId: macId,
        label: "Mac worker",
        publicKey,
      },
      process.env.ANTIX_CLERK_SESSION_TOKEN,
    );
    accessToken = provisioned.accessToken;
  } else {
    ({ accessToken, browser } = await authorizeMac(origin, macId, publicKey));
  }
}
if (!browser) throw new Error("The Mac must be paired with a browser device.");
const pair = {
  browser,
  mac: macId,
  commands: randomUUID(),
  results: randomUUID(),
  key: randomBytes(32).toString("base64url"),
};
const channel = await openLiveChannel(pair, "mac", async (frame) => {
  for (;;) {
    const token = accessToken;
    try {
      return await post("/v1/frames", frame, token);
    } catch (error) {
      if (
        !(error instanceof RelayHttpError) ||
        error.status !== 401 ||
        !publicKey
      )
        throw error;
      if (accessToken !== token) continue;
      renewal ??= renewCredential().finally(() => {
        renewal = undefined;
      });
      await renewal;
    }
  }
});

async function renewCredential() {
  console.log(
    "Mac authorization expired. Approve the new link to keep this pairing.",
  );
  const replacement = await authorizeMac(origin, macId, publicKey, browser);
  if (replacement.browser !== browser)
    throw new Error("Approval must use the original paired browser.");
  accessToken = replacement.accessToken;
}
for (const sessionId of [pair.commands, pair.results]) {
  await post("/v1/sessions", { sessionId });
  await post("/v1/sessions/" + sessionId + "/devices", { deviceId: browser });
}
const directory = await mkdtemp(join(tmpdir(), "antix-handoff-"));
const worker = new mac.DesktopWorker({
  adapters: new mac.AdapterManager([
    new CodexAdapter(new ProcessCodexConnectionFactory(), {
      model: process.env.ANTIX_CODEX_MODEL,
    }),
  ]),
  workspaces: await mac.WorkspaceGuard.create([workspace]),
  policy: new mac.LocalPolicyEngine(),
  redactor: new mac.SecretRedactor([]),
  checkpoints: new mac.MemoryCheckpointStore(),
  audit: new mac.MemoryAuditStore(),
  handoffs: new mac.FileHandoffStore(directory),
  decideApproval: async () => "rejected",
});
console.log(
  "Private pairing code for the selected browser:",
  JSON.stringify(pair),
);
console.log("Recovery files:", directory);
let active;
async function run(message) {
  const id = randomUUID();
  active = id;
  let status = "interrupted";
  let reply;
  try {
    const events = await worker.run({
      commandId: id,
      sessionId: randomUUID(),
      adapterId: "codex",
      workspacePath: workspace,
      prompt: message.prompt,
      continuity: {
        enabled: message.continuity === true,
        objective: message.prompt,
        projectName: "Mac workspace",
        plannedSteps: [],
        pendingCommands: [],
      },
    });
    reply = events
      .filter((e) => e.type === "assistant.message.completed")
      .at(-1)?.payload.text;
    status = events.at(-1)?.type ?? "interrupted";
  } catch {
    console.error("The worker command failed locally.");
  }
  try {
    const handoff = await readFile(join(directory, id + ".md"), "utf8").catch(
      () => undefined,
    );
    await channel.send({
      status,
      text: reply?.slice(0, 20000),
      handoff: handoff?.slice(0, 20000),
    });
  } finally {
    active = undefined;
  }
}
let disconnected = false;
for (;;) {
  let messages;
  try {
    messages = await channel.receive();
    if (disconnected) console.log("Relay connection restored.");
    disconnected = false;
  } catch (error) {
    if (error instanceof RelayHttpError && error.status === 403) throw error;
    if (!disconnected)
      console.error(
        "Relay disconnected. Retrying without discarding the pairing.",
      );
    disconnected = true;
    await delay(5000);
    continue;
  }
  for (const msg of messages) {
    if (msg?.type === "stop" && active) {
      const target = active;
      while (
        active === target &&
        !(await worker.cancel(target, "Stopped by paired browser"))
      )
        await delay(100);
    }
    if (
      msg?.type === "run" &&
      !active &&
      typeof msg.prompt === "string" &&
      msg.prompt.trim() &&
      msg.prompt.length <= 20000
    )
      void run(msg).catch(() =>
        console.error("Result delivery failed; inspect local recovery files."),
      );
  }
  await delay(2500);
}
