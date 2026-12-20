/* global self, caches */

const STATIC_CACHE = "antix-static-v2";
const STATIC_PATHS = new Set(["/manifest.webmanifest", "/icon.svg"]);

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then(async (cache) => {
      await cache.addAll([...STATIC_PATHS]);
      await self.skipWaiting();
    }),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter(
            (name) => name.startsWith("antix-static-") && name !== STATIC_CACHE,
          )
          .map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (
    request.method !== "GET" ||
    url.origin !== self.location.origin ||
    !STATIC_PATHS.has(url.pathname)
  )
    return;
  event.respondWith(
    caches
      .open(STATIC_CACHE)
      .then(async (cache) => (await cache.match(request)) ?? fetch(request)),
  );
});

self.addEventListener("push", (event) => {
  let payload;
  try {
    payload = event.data?.json();
  } catch {
    return;
  }
  if (!isSafePushPayload(payload)) return;
  const title =
    payload.type === "approval_needed"
      ? "Antix needs your decision"
      : payload.type === "command_completed"
        ? "Antix task finished"
        : "Antix task needs attention";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: "Open Antix to review it securely.",
      icon: "/icon.svg",
      data: { sessionId: payload.sessionId },
      tag: `antix:${payload.sessionId}`,
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const sessionId = event.notification.data?.sessionId;
  if (!safeSessionId(sessionId)) return;
  const target = `/?session=${encodeURIComponent(sessionId)}`;
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then(async (clients) => {
        const client = clients[0];
        if (client) {
          await client.navigate(target);
          return client.focus();
        }
        return self.clients.openWindow(target);
      }),
  );
});

function isSafePushPayload(value) {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.keys(value).sort().join(",") === "sessionId,type" &&
    ["approval_needed", "command_completed", "command_error"].includes(
      value.type,
    ) &&
    safeSessionId(value.sessionId)
  );
}

function safeSessionId(value) {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/u.test(value);
}
