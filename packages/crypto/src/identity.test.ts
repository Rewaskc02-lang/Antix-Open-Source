import { describe, expect, it } from "vitest";

import {
  DeviceIdentityStore,
  MemorySecureKeyBackend,
  verifyDeviceSignature,
} from "./identity.js";

describe("DeviceIdentityStore", () => {
  it("creates stable public identity backed by non-extractable private keys", async () => {
    const backend = new MemorySecureKeyBackend();
    const store = new DeviceIdentityStore(backend);
    const identity = await store.create("phone");

    expect(identity.deviceId).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(identity.publicKeys.signing.kty).toBe("EC");
    expect(identity.publicKeys.agreement.kty).toBe("EC");
    expect(await store.load("phone")).toEqual(identity);
    expect(backend.privateKeysAreNonExtractable("phone")).toBe(true);
    expect(identity).not.toHaveProperty("privateKey");
  });

  it("signs without exposing private key material", async () => {
    const store = new DeviceIdentityStore(new MemorySecureKeyBackend());
    const identity = await store.create("desktop");
    const message = new TextEncoder().encode("action-bound-message");
    const signature = await store.sign("desktop", message);

    await expect(
      verifyDeviceSignature(identity.publicKeys.signing, message, signature),
    ).resolves.toBe(true);
    await expect(
      verifyDeviceSignature(
        identity.publicKeys.signing,
        new TextEncoder().encode("changed-message"),
        signature,
      ),
    ).resolves.toBe(false);
  });

  it("derives the same non-extractable shared key on two devices", async () => {
    const desktop = new DeviceIdentityStore(new MemorySecureKeyBackend());
    const phone = new DeviceIdentityStore(new MemorySecureKeyBackend());
    const desktopIdentity = await desktop.create("desktop");
    const phoneIdentity = await phone.create("phone");

    const desktopKey = await desktop.deriveSharedKey(
      "desktop",
      phoneIdentity.publicKeys.agreement,
      "pairing-1",
    );
    const phoneKey = await phone.deriveSharedKey(
      "phone",
      desktopIdentity.publicKeys.agreement,
      "pairing-1",
    );
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const plaintext = new TextEncoder().encode("shared-secret-proof");
    const ciphertext = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      desktopKey,
      plaintext,
    );
    const decrypted = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv },
      phoneKey,
      ciphertext,
    );

    expect(new TextDecoder().decode(decrypted)).toBe("shared-secret-proof");
    expect(desktopKey.extractable).toBe(false);
    expect(phoneKey.extractable).toBe(false);
  });

  it("deletes an identity and its private operations", async () => {
    const store = new DeviceIdentityStore(new MemorySecureKeyBackend());
    await store.create("lost-device");
    await store.delete("lost-device");

    await expect(store.load("lost-device")).resolves.toBeUndefined();
    await expect(
      store.sign("lost-device", new Uint8Array([1])),
    ).rejects.toThrow("Unknown device identity");
  });
});
