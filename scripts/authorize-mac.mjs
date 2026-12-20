import { createServer } from "node:http";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { once } from "node:events";

export async function authorizeMac(
  origin,
  deviceId,
  publicKey,
  expectedBrowser,
) {
  const state = randomBytes(32).toString("hex");
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const callback = "http://127.0.0.1:" + server.address().port;
  const approval = new URL("/", origin);
  // Older service workers cached "/" permanently. Use a fresh document URL
  // while keeping the approval details in the fragment.
  approval.searchParams.set("view", "mac-approval");
  approval.hash = new URLSearchParams({
    macApproval: "1",
    callback,
    state,
    deviceId,
    publicKey,
    ...(expectedBrowser ? { expectedBrowser } : {}),
  }).toString();
  try {
    return await new Promise((resolve, reject) => {
      let completed = false;
      const timeout = setTimeout(
        () =>
          reject(
            new Error("Mac approval expired. Restart the worker to try again."),
          ),
        180_000,
      );
      server.once("close", () => clearTimeout(timeout));
      server.on("request", async (request, response) => {
        response.setHeader("Cache-Control", "no-store");
        response.setHeader("Referrer-Policy", "no-referrer");
        if (request.headers.host !== new URL(callback).host) {
          response.writeHead(403).end();
          return;
        }
        if (request.method === "GET" && request.url === "/") {
          response.setHeader(
            "Content-Security-Policy",
            "default-src 'none'; script-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'",
          );
          response
            .writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
            .end(
              '<!doctype html><title>Antix Mac approval</title><p id="status">Finishing approval…</p><script src="/finish.js"></script>',
            );
          return;
        }
        if (request.method === "GET" && request.url === "/finish.js") {
          response.writeHead(200, {
            "Content-Type": "text/javascript; charset=utf-8",
          }).end(`
const data = location.hash.slice(1);
history.replaceState(null, "", "/");
fetch("/approve", {method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:data})
  .then(r => { if (!r.ok) throw Error(); document.querySelector("#status").textContent = "Mac authorized. Return to Antix and use the private pairing code from Terminal."; })
  .catch(() => document.querySelector("#status").textContent = "Authorization failed. Restart pairing.");
`);
          return;
        }
        if (
          request.method !== "POST" ||
          request.url !== "/approve" ||
          request.headers.origin !== callback
        ) {
          response.writeHead(403).end();
          return;
        }
        let body = "";
        try {
          for await (const chunk of request) {
            body += chunk;
            if (body.length > 1024) throw new Error();
          }
          const params = new URLSearchParams(body);
          const received = params.get("state") ?? "";
          const accessToken = params.get("accessToken") ?? "";
          const browser = params.get("browser") ?? "";
          if (
            completed ||
            !/^[0-9a-f]{64}$/u.test(received) ||
            !timingSafeEqual(Buffer.from(received), Buffer.from(state)) ||
            !/^[\w-]{64}$/u.test(accessToken) ||
            !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu.test(browser) ||
            (expectedBrowser && browser !== expectedBrowser)
          )
            throw new Error();
          completed = true;
          const finished = once(response, "finish");
          response.writeHead(204).end();
          await finished;
          resolve({ accessToken, browser });
        } catch {
          response.writeHead(400).end();
        }
      });
      console.log(
        "Open this link on this Mac to authorize the worker:",
        approval.href,
      );
      console.log("Mac approval confirmation code:", state.slice(0, 8));
    });
  } finally {
    server.close();
    server.closeAllConnections();
  }
}
