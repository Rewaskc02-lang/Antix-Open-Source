/* global document, window */

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID, randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import {
  createRelayServer,
  MemoryRelayStore,
  digestToken,
} from "../../apps/relay/dist/index.js";
const requireWeb = createRequire(
  new URL("../../apps/web/package.json", import.meta.url),
);
const requireRelay = createRequire(
  new URL("../../apps/relay/package.json", import.meta.url),
);
const { chromium } = requireWeb("@playwright/test");
const { build } = requireRelay("esbuild");
const userId = randomUUID(),
  store = new MemoryRelayStore();
async function device() {
  const deviceId = randomUUID(),
    accessToken = randomBytes(48).toString("base64url");
  await store.registerDevice({
    deviceId,
    userId,
    label: "Test",
    publicKey: "a".repeat(40),
    revokedAt: null,
  });
  store.issueToken(digestToken(accessToken), { userId, deviceId });
  return { deviceId, accessToken };
}
const phone = await device(),
  mac = await device();
const relay = await createRelayServer({ store, logger: false });
const origin = await relay.listen({ host: "127.0.0.1", port: 0 });
const workspace = await mkdtemp(join(tmpdir(), "antix-browser-test-"));
const child = spawn(
  process.execPath,
  ["scripts/live-worker.mjs", workspace, phone.deviceId],
  {
    env: {
      ...process.env,
      ANTIX_ORIGIN: origin,
      ANTIX_MAC_DEVICE_ID: mac.deviceId,
      ANTIX_MAC_ACCESS_TOKEN: mac.accessToken,
    },
    stdio: ["ignore", "pipe", "inherit"],
  },
);
let browser;
try {
  const lines = createInterface({ input: child.stdout });
  const first = await lines[Symbol.asyncIterator]().next();
  assert.ok(first.value?.startsWith("Private pairing code"));
  const code = first.value.slice(first.value.indexOf("{"));
  const bundle = await build({
    stdin: {
      resolveDir: process.cwd() + "/apps/web",
      loader: "jsx",
      contents: `import React from 'react';import {createRoot} from 'react-dom/client';import {LiveWorker} from './src/live-worker';import {RelaySessionContext} from './src/relay-bootstrap';const phone=${JSON.stringify(phone)};const session={...phone,credential:async (rejected)=>rejected ? phone.accessToken : 'expired-browser-test-token'};createRoot(document.querySelector('main')).render(<RelaySessionContext.Provider value={session}><LiveWorker/></RelaySessionContext.Provider>);`,
    },
    jsx: "automatic",
    bundle: true,
    write: false,
    outdir: "dist",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  browser = await chromium.launch();
  const page = await browser.newPage();
  let rejectedCredential = false;
  let lostAppendResponse = false;
  await page.route(origin + "/v1/frames", async (route) => {
    const request = route.request();
    if (
      request.headers().authorization === "Bearer expired-browser-test-token"
    ) {
      rejectedCredential = true;
      return route.fulfill({ status: 401 });
    }
    if (
      !lostAppendResponse &&
      request.postDataJSON()?.type === "event.append"
    ) {
      const committed = await route.fetch();
      assert.equal(committed.status(), 200);
      lostAppendResponse = true;
      return route.fulfill({ status: 503 });
    }
    return route.continue();
  });
  await page.route(origin + "/test", (route) =>
    route.fulfill({ contentType: "text/html", body: "<main></main>" }),
  );
  await page.goto(origin + "/test");
  const script = bundle.outputFiles.find((output) =>
    output.path.endsWith(".js"),
  );
  const styles = bundle.outputFiles.find((output) =>
    output.path.endsWith(".css"),
  );
  assert.ok(script && styles);
  await page.addStyleTag({ content: styles.text });
  await page.addScriptTag({ content: script.text });
  await page
    .getByRole("complementary", { name: "Rewas’s robot avatar" })
    .waitFor();
  for (const width of [320, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    );
  }
  await page.getByLabel("Private pairing code").fill(code);
  await page.getByText("Connect to Mac").click();
  const marker = randomUUID();
  await page
    .getByLabel("Task", { exact: true })
    .fill(
      "Write an extended calculator test plan. Include this marker in your response: " +
        marker +
        ". Do not use tools.",
    );
  await page.getByText("Run on Mac").click();
  await page.getByText("Stop agent").click();
  const note = page.getByLabel("Saved handoff");
  await note.waitFor({ timeout: 60000 });
  assert.ok((await note.inputValue()).includes(marker));
  await note.fill(
    (await note.inputValue()) +
      "\nReply with the verification marker only. Do not use tools.",
  );
  await page.getByText("Continue in a fresh Codex session").click();
  await page
    .getByRole("status")
    .filter({ hasText: "session.completed" })
    .waitFor({ timeout: 90000 });
  assert.ok((await page.getByRole("status").innerText()).includes(marker));
  assert.ok(rejectedCredential && lostAppendResponse);
  console.log("Browser interruption and fresh Codex handoff passed.");
} finally {
  child.kill();
  await browser?.close();
  await relay.close();
}
