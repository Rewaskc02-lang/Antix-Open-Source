import { describe, expect, it } from "vitest";

import { DeviceIdentityStore, MemorySecureKeyBackend } from "./identity.js";
import {
  DesktopPairingCoordinator,
  parsePairingQr,
  preparePairingResponse,
  serializePairingQr,
} from "./pairing.js";

const NOW = new Date("2026-11-27T10:00:00.000Z");

async function identities() {
  const desktopStore = new DeviceIdentityStore(new MemorySecureKeyBackend());
  const phoneStore = new DeviceIdentityStore(new MemorySecureKeyBackend());
  await desktopStore.create("desktop");
  await phoneStore.create("phone");
  return { desktopStore, phoneStore };
}

describe("secure pairing", () => {
  it("round-trips a public-only QR payload and shows matching verification codes", async () => {
    const { desktopStore, phoneStore } = await identities();
    const desktop = new DesktopPairingCoordinator(desktopStore, "desktop");
    const offer = await desktop.createOffer("https://relay.example.test", NOW);
    const qr = serializePairingQr(offer);
    const scanned = parsePairingQr(qr);
    const phone = await preparePairingResponse(
      scanned,
      phoneStore,
      "phone",
      NOW,
    );
    const pairedDesktop = await desktop.complete(
      offer,
      phone.response,
      phone.verificationCode,
      NOW,
    );

    expect(qr).not.toContain('"d"');
    expect(pairedDesktop.verificationCode).toBe(phone.verificationCode);
    expect(phone.verificationCode).toMatch(/^\d{6}$/u);

    const iv = crypto.getRandomValues(new Uint8Array(12));
    const plaintext = new TextEncoder().encode("pairing-proof");
    const ciphertext = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      phone.sharedKey,
      plaintext,
    );
    const decrypted = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv },
      pairedDesktop.sharedKey,
      ciphertext,
    );
    expect(new TextDecoder().decode(decrypted)).toBe("pairing-proof");
  });

  it("rejects an expired pairing offer", async () => {
    const { desktopStore, phoneStore } = await identities();
    const desktop = new DesktopPairingCoordinator(desktopStore, "desktop");
    const offer = await desktop.createOffer(
      "https://relay.example.test",
      NOW,
      1_000,
    );

    await expect(
      preparePairingResponse(
        offer,
        phoneStore,
        "phone",
        new Date("2026-11-27T10:00:01.001Z"),
      ),
    ).rejects.toThrow("expired");
  });

  it("rejects a mismatched verification code without consuming the token", async () => {
    const { desktopStore, phoneStore } = await identities();
    const desktop = new DesktopPairingCoordinator(desktopStore, "desktop");
    const offer = await desktop.createOffer("https://relay.example.test", NOW);
    const phone = await preparePairingResponse(offer, phoneStore, "phone", NOW);

    await expect(
      desktop.complete(offer, phone.response, "000000", NOW),
    ).rejects.toThrow("Verification code");
    await expect(
      desktop.complete(offer, phone.response, phone.verificationCode, NOW),
    ).resolves.toEqual(
      expect.objectContaining({ verificationCode: phone.verificationCode }),
    );
  });

  it("rejects reuse of a completed single-use token", async () => {
    const { desktopStore, phoneStore } = await identities();
    const desktop = new DesktopPairingCoordinator(desktopStore, "desktop");
    const offer = await desktop.createOffer("https://relay.example.test", NOW);
    const phone = await preparePairingResponse(offer, phoneStore, "phone", NOW);
    await desktop.complete(offer, phone.response, phone.verificationCode, NOW);

    await expect(
      desktop.complete(offer, phone.response, phone.verificationCode, NOW),
    ).rejects.toThrow("already used");
  });

  it("rejects a device id that does not match its public keys", async () => {
    const { desktopStore, phoneStore } = await identities();
    const desktop = new DesktopPairingCoordinator(desktopStore, "desktop");
    const offer = await desktop.createOffer("https://relay.example.test", NOW);
    const phone = await preparePairingResponse(offer, phoneStore, "phone", NOW);

    await expect(
      desktop.complete(
        offer,
        {
          ...phone.response,
          phone: { ...phone.response.phone, deviceId: "substituted-device" },
        },
        phone.verificationCode,
        NOW,
      ),
    ).rejects.toThrow("does not match its public keys");
  });

  it.each([
    "http://relay.example.test",
    "https://user:password@relay.example.test",
    "https://relay.example.test/path#fragment",
  ])("rejects unsafe relay URL %s", async (relayUrl) => {
    const { desktopStore } = await identities();
    const desktop = new DesktopPairingCoordinator(desktopStore, "desktop");
    await expect(desktop.createOffer(relayUrl, NOW)).rejects.toThrow(
      "relay URL",
    );
  });

  it("rejects a QR payload containing private key material", async () => {
    const { desktopStore } = await identities();
    const desktop = new DesktopPairingCoordinator(desktopStore, "desktop");
    const offer = await desktop.createOffer("https://relay.example.test", NOW);
    const unsafe = JSON.stringify({
      ...offer,
      desktop: {
        ...offer.desktop,
        publicKeys: {
          ...offer.desktop.publicKeys,
          agreement: { ...offer.desktop.publicKeys.agreement, d: "private" },
        },
      },
    });

    expect(() => parsePairingQr(unsafe)).toThrow("private");
  });
});
