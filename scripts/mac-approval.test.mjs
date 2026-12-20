import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createInterface } from "node:readline";
import test from "node:test";

test("Mac authorization accepts only the matching local one-time callback", async () => {
  const child = spawn(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      'import {authorizeMac} from "./scripts/authorize-mac.mjs"; console.log(JSON.stringify(await authorizeMac("https://antix.example","test-device","test-key")));',
    ],
    { stdio: ["ignore", "pipe", "inherit"] },
  );
  const lines = createInterface({ input: child.stdout })[
    Symbol.asyncIterator
  ]();
  const exited = once(child, "exit");
  try {
    const line = (await lines.next()).value;
    const approval = new URL(line.slice(line.indexOf("https://")));
    const parameters = new URLSearchParams(approval.hash.slice(1));
    const callback = parameters.get("callback");
    assert.match(callback, /^http:\/\/127\.0\.0\.1:\d+$/);
    const browser = randomUUID();
    const accessToken = "x".repeat(64);
    const post = (origin, state) =>
      fetch(callback + "/approve", {
        method: "POST",
        headers: { origin },
        body: new URLSearchParams({ state, browser, accessToken }),
      });
    assert.equal(
      (await post("https://other.example", parameters.get("state"))).status,
      403,
    );
    assert.equal((await post(callback, "0".repeat(64))).status, 400);
    assert.equal((await post(callback, parameters.get("state"))).status, 204);
    assert.match((await lines.next()).value, /confirmation code/);
    assert.deepEqual(JSON.parse((await lines.next()).value), {
      accessToken,
      browser,
    });
    assert.deepEqual(await exited, [0, null]);
  } finally {
    child.kill();
  }
});
