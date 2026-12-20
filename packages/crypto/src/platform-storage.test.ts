import { describe, expect, it } from "vitest";

import {
  assessBrowserKeyStorage,
  IndexedDbSecureKeyBackend,
} from "./platform-storage.js";

describe("browser secure-key storage capability assessment", () => {
  it("supports non-extractable CryptoKey storage only when every boundary exists", () => {
    expect(
      assessBrowserKeyStorage({
        secureContext: true,
        webCrypto: true,
        indexedDb: true,
        cryptoKeyStructuredClone: true,
      }),
    ).toEqual({ supported: true, limitations: [] });
  });

  it("fails closed and reports missing browser protections", () => {
    expect(
      assessBrowserKeyStorage({
        secureContext: false,
        webCrypto: true,
        indexedDb: false,
        cryptoKeyStructuredClone: false,
      }),
    ).toEqual({
      supported: false,
      limitations: [
        "secure-context-required",
        "indexeddb-unavailable",
        "cryptokey-clone-unavailable",
      ],
    });
  });

  it("refuses to create a key backend outside a secure browser context", () => {
    expect(
      () => new IndexedDbSecureKeyBackend("test", {} as IDBFactory),
    ).toThrow("Secure browser key storage is unavailable");
  });
});
