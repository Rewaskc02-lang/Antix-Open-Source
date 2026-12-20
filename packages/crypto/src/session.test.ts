import { describe, expect, it } from "vitest";

import { DeviceIdentityStore, MemorySecureKeyBackend } from "./identity.js";
import {
  DesktopPairingCoordinator,
  preparePairingResponse,
} from "./pairing.js";
import {
  DeviceRevocationRegistry,
  SessionCipher,
  SessionKeyManager,
  unwrapSessionKey,
} from "./session.js";

const NOW = new Date("2026-11-27T10:00:00.000Z");

async function pairedKeys() {
  const desktopStore = new DeviceIdentityStore(new MemorySecureKeyBackend());
  const phoneStore = new DeviceIdentityStore(new MemorySecureKeyBackend());
  const desktopIdentity = await desktopStore.create("desktop");
  const phoneIdentity = await phoneStore.create("phone");
  const coordinator = new DesktopPairingCoordinator(desktopStore, "desktop");
  const offer = await coordinator.createOffer(
    "https://relay.example.test",
    NOW,
  );
  const phone = await preparePairingResponse(offer, phoneStore, "phone", NOW);
  const desktop = await coordinator.complete(
    offer,
    phone.response,
    phone.verificationCode,
    NOW,
  );
  return {
    desktopIdentity,
    phoneIdentity,
    desktopWrappingKey: desktop.sharedKey,
    phoneWrappingKey: phone.sharedKey,
  };
}

describe("authenticated session encryption", () => {
  it("rejects values that cannot become a JSON payload", async () => {
    const rotation = await new SessionKeyManager(
      "json-session",
      new DeviceRevocationRegistry(),
    ).rotate([]);
    const cipher = new SessionCipher({
      sessionId: "json-session",
      keyId: rotation.keyId,
      localDeviceId: "desktop",
      expectedPeerDeviceId: "phone",
      key: rotation.localKey,
    });

    await expect(cipher.encrypt(undefined)).rejects.toThrow(
      "JSON serializable",
    );
  });

  it("round-trips JSON while relay-facing data contains ciphertext only", async () => {
    const pairing = await pairedKeys();
    const revocations = new DeviceRevocationRegistry();
    const manager = new SessionKeyManager("session-1", revocations);
    const rotation = await manager.rotate([
      {
        deviceId: pairing.desktopIdentity.deviceId,
        wrappingKey: pairing.desktopWrappingKey,
      },
      {
        deviceId: pairing.phoneIdentity.deviceId,
        wrappingKey: pairing.phoneWrappingKey,
      },
    ]);
    const phoneKey = await unwrapSessionKey(
      rotation.wrappedKeys.get(pairing.phoneIdentity.deviceId)!,
      pairing.phoneWrappingKey,
      pairing.phoneIdentity.deviceId,
      revocations,
    );
    const sender = new SessionCipher({
      sessionId: "session-1",
      keyId: rotation.keyId,
      localDeviceId: pairing.desktopIdentity.deviceId,
      expectedPeerDeviceId: pairing.phoneIdentity.deviceId,
      key: rotation.localKey,
    });
    const receiver = new SessionCipher({
      sessionId: "session-1",
      keyId: rotation.keyId,
      localDeviceId: pairing.phoneIdentity.deviceId,
      expectedPeerDeviceId: pairing.desktopIdentity.deviceId,
      key: phoneKey,
    });
    const canary = "PLAINTEXT_CANARY_phase4";
    const encrypted = await sender.encrypt({ prompt: canary });

    expect(JSON.stringify(encrypted)).not.toContain(canary);
    await expect(receiver.decrypt(encrypted)).resolves.toEqual({
      prompt: canary,
    });
  });

  it("rejects tampering, wrong keys, and replay without consuming a valid message", async () => {
    const key = (
      await new SessionKeyManager(
        "session-1",
        new DeviceRevocationRegistry(),
      ).rotate([])
    ).localKey;
    const wrongKey = (
      await new SessionKeyManager(
        "session-1",
        new DeviceRevocationRegistry(),
      ).rotate([])
    ).localKey;
    const sender = new SessionCipher({
      sessionId: "session-1",
      keyId: "key-1",
      localDeviceId: "desktop",
      expectedPeerDeviceId: "phone",
      key,
    });
    const receiver = new SessionCipher({
      sessionId: "session-1",
      keyId: "key-1",
      localDeviceId: "phone",
      expectedPeerDeviceId: "desktop",
      key,
    });
    const wrongReceiver = new SessionCipher({
      sessionId: "session-1",
      keyId: "key-1",
      localDeviceId: "phone",
      expectedPeerDeviceId: "desktop",
      key: wrongKey,
    });
    const encrypted = await sender.encrypt({ command: "safe" });
    const tampered = { ...encrypted, sequence: encrypted.sequence + 1 };

    await expect(receiver.decrypt(tampered)).rejects.toThrow(
      "Decryption failed",
    );
    await expect(wrongReceiver.decrypt(encrypted)).rejects.toThrow(
      "Decryption failed",
    );
    await expect(receiver.decrypt(encrypted)).resolves.toEqual({
      command: "safe",
    });
    await expect(receiver.decrypt(encrypted)).rejects.toThrow(
      "Replay detected",
    );
  });

  it("rotates keys and excludes revoked devices from future session keys", async () => {
    const pairing = await pairedKeys();
    const revocations = new DeviceRevocationRegistry();
    const manager = new SessionKeyManager("session-rotation", revocations);
    const recipients = [
      {
        deviceId: pairing.desktopIdentity.deviceId,
        wrappingKey: pairing.desktopWrappingKey,
      },
      {
        deviceId: pairing.phoneIdentity.deviceId,
        wrappingKey: pairing.phoneWrappingKey,
      },
    ];
    const first = await manager.rotate(recipients);
    const oldPhoneKey = await unwrapSessionKey(
      first.wrappedKeys.get(pairing.phoneIdentity.deviceId)!,
      pairing.phoneWrappingKey,
      pairing.phoneIdentity.deviceId,
      revocations,
    );
    revocations.revoke(pairing.phoneIdentity.deviceId);
    const second = await manager.rotate(recipients);

    expect(second.keyId).not.toBe(first.keyId);
    expect(second.wrappedKeys.has(pairing.phoneIdentity.deviceId)).toBe(false);
    await expect(
      unwrapSessionKey(
        first.wrappedKeys.get(pairing.phoneIdentity.deviceId)!,
        pairing.phoneWrappingKey,
        pairing.phoneIdentity.deviceId,
        revocations,
      ),
    ).rejects.toThrow("revoked");

    const newSender = new SessionCipher({
      sessionId: "session-rotation",
      keyId: second.keyId,
      localDeviceId: pairing.desktopIdentity.deviceId,
      expectedPeerDeviceId: pairing.phoneIdentity.deviceId,
      key: second.localKey,
    });
    const stalePhone = new SessionCipher({
      sessionId: "session-rotation",
      keyId: second.keyId,
      localDeviceId: pairing.phoneIdentity.deviceId,
      expectedPeerDeviceId: pairing.desktopIdentity.deviceId,
      key: oldPhoneKey,
    });
    await expect(
      stalePhone.decrypt(await newSender.encrypt({ future: true })),
    ).rejects.toThrow("Decryption failed");
  });
});
