import {
  DesktopPairingCoordinator,
  DeviceIdentityStore,
  DeviceRevocationRegistry,
  MemorySecureKeyBackend,
  SessionCipher,
  SessionKeyManager,
  preparePairingResponse,
  unwrapSessionKey,
} from "../../packages/crypto/dist/index.js";

const now = new Date("2026-11-27T10:00:00.000Z");
const desktopStore = new DeviceIdentityStore(new MemorySecureKeyBackend());
const phoneStore = new DeviceIdentityStore(new MemorySecureKeyBackend());
const desktopIdentity = await desktopStore.create("desktop");
const phoneIdentity = await phoneStore.create("phone");

const coordinator = new DesktopPairingCoordinator(desktopStore, "desktop");
const offer = await coordinator.createOffer("https://relay.example.test", now);
const phonePairing = await preparePairingResponse(
  offer,
  phoneStore,
  "phone",
  now,
);
const desktopPairing = await coordinator.complete(
  offer,
  phonePairing.response,
  phonePairing.verificationCode,
  now,
);

const revocations = new DeviceRevocationRegistry();
const rotation = await new SessionKeyManager(
  "demo-session",
  revocations,
).rotate([
  {
    deviceId: phoneIdentity.deviceId,
    wrappingKey: phonePairing.sharedKey,
  },
]);
const phoneSessionKey = await unwrapSessionKey(
  rotation.wrappedKeys.get(phoneIdentity.deviceId),
  phonePairing.sharedKey,
  phoneIdentity.deviceId,
  revocations,
);
const desktopCipher = new SessionCipher({
  sessionId: "demo-session",
  keyId: rotation.keyId,
  localDeviceId: desktopIdentity.deviceId,
  expectedPeerDeviceId: phoneIdentity.deviceId,
  key: rotation.localKey,
});
const phoneCipher = new SessionCipher({
  sessionId: "demo-session",
  keyId: rotation.keyId,
  localDeviceId: phoneIdentity.deviceId,
  expectedPeerDeviceId: desktopIdentity.deviceId,
  key: phoneSessionKey,
});
const canary = "DEMO_PRIVATE_PROMPT";
const encrypted = await desktopCipher.encrypt({ prompt: canary });
const decrypted = await phoneCipher.decrypt(encrypted);

console.log(
  JSON.stringify(
    {
      verificationCodesMatch:
        desktopPairing.verificationCode === phonePairing.verificationCode,
      relayPayloadContainsPlaintext: JSON.stringify(encrypted).includes(canary),
      decryptedMessageMatches: decrypted.prompt === canary,
      sessionKeysExtractable:
        rotation.localKey.extractable || phoneSessionKey.extractable,
    },
    null,
    2,
  ),
);
