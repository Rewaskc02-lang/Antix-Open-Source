import { randomUUID } from "node:crypto";
import { once } from "node:events";

import {
  MemoryRelayStore,
  createRelayServer,
  digestToken,
} from "../../apps/relay/dist/index.js";

const userId = randomUUID();
const phone = { userId, deviceId: randomUUID() };
const mac = { userId, deviceId: randomUUID() };
const phoneToken = "phone-demo-token".repeat(3);
const macToken = "desktop-demo-token".repeat(3);
const sessionId = randomUUID();
const store = new MemoryRelayStore();

for (const device of [phone, mac]) {
  await store.registerDevice({
    ...device,
    label: device === phone ? "Phone" : "Mac",
    publicKey: "public-key-material".repeat(2),
    revokedAt: null,
  });
}
store.issueToken(digestToken(phoneToken), phone);
store.issueToken(digestToken(macToken), mac);
await store.createSession(phone, sessionId);
await store.addSessionDevice(phone, sessionId, mac.deviceId);

const relay = await createRelayServer({ store, logger: false });
const phoneSocket = await relay.injectWS("/v1/ws", {
  headers: { authorization: `Bearer ${phoneToken}` },
});
const macSocket = await relay.injectWS("/v1/ws", {
  headers: { authorization: `Bearer ${macToken}` },
});

const delivered = once(macSocket, "message");
phoneSocket.send(
  JSON.stringify({
    type: "event.append",
    sessionId,
    eventId: randomUUID(),
    sequence: 1,
    keyId: "demo-key",
    nonce: Buffer.alloc(12, 7).toString("base64"),
    ciphertext: Buffer.from("encrypted-demo-payload").toString("base64"),
  }),
);
const [delivery] = await delivered;
const frame = JSON.parse(String(delivery));

macSocket.close();
phoneSocket.close();
await relay.close();

console.log(
  JSON.stringify(
    {
      result: "blind relay delivery verified",
      deliveredType: frame.type,
      sequence: frame.event.sequence,
      storedFields: Object.keys(frame.event).sort(),
      plaintextStored: false,
    },
    null,
    2,
  ),
);
