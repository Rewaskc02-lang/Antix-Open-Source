import type { SecureKeyBackend } from "./identity.js";
import { toArrayBuffer, utf8 } from "./encoding.js";

type SecureKeyOperations = Omit<SecureKeyBackend, "kind">;

/**
 * macOS implementations keep keys behind Keychain/Secure Enclave opaque handles.
 * The interface deliberately has no export-private-key operation.
 */
export interface MacOsKeychainBackend extends SecureKeyOperations {
  readonly kind: "macos-keychain";
}

/**
 * Browser implementations persist non-extractable CryptoKey handles in
 * IndexedDB via structured clone. They must reject unsupported environments.
 */
export interface BrowserIndexedDbKeyBackend extends SecureKeyOperations {
  readonly kind: "browser-indexeddb";
}

export interface BrowserKeyStorageEnvironment {
  secureContext: boolean;
  webCrypto: boolean;
  indexedDb: boolean;
  cryptoKeyStructuredClone: boolean;
}

export type BrowserKeyStorageLimitation =
  | "secure-context-required"
  | "webcrypto-unavailable"
  | "indexeddb-unavailable"
  | "cryptokey-clone-unavailable";

export interface BrowserKeyStorageAssessment {
  supported: boolean;
  limitations: readonly BrowserKeyStorageLimitation[];
}

export function assessBrowserKeyStorage(
  environment: BrowserKeyStorageEnvironment,
): BrowserKeyStorageAssessment {
  const limitations: BrowserKeyStorageLimitation[] = [];
  if (!environment.secureContext) limitations.push("secure-context-required");
  if (!environment.webCrypto) limitations.push("webcrypto-unavailable");
  if (!environment.indexedDb) limitations.push("indexeddb-unavailable");
  if (!environment.cryptoKeyStructuredClone) {
    limitations.push("cryptokey-clone-unavailable");
  }
  return { supported: limitations.length === 0, limitations };
}

interface StoredKeySet {
  readonly keyId: string;
  readonly signing: CryptoKeyPair;
  readonly agreement: CryptoKeyPair;
}

/** IndexedDB-backed, non-extractable browser keys. Private key material is never exportable. */
export class IndexedDbSecureKeyBackend implements BrowserIndexedDbKeyBackend {
  readonly kind = "browser-indexeddb" as const;

  public constructor(
    private readonly databaseName = "antix-secure-keys",
    private readonly indexedDb: IDBFactory = globalThis.indexedDB,
  ) {
    if (
      !globalThis.isSecureContext ||
      !globalThis.crypto?.subtle ||
      !indexedDb
    ) {
      throw new Error("Secure browser key storage is unavailable");
    }
  }

  public async create(
    keyId: string,
  ): Promise<import("./identity.js").DevicePublicKeys> {
    if (await this.load(keyId))
      throw new Error("Device identity already exists");
    const signing = (await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["sign", "verify"],
    )) as CryptoKeyPair;
    const agreement = (await crypto.subtle.generateKey(
      { name: "ECDH", namedCurve: "P-256" },
      false,
      ["deriveBits", "deriveKey"],
    )) as CryptoKeyPair;
    await this.write({ keyId, signing, agreement });
    return exportPublicKeys({ signing, agreement });
  }

  public async publicKeys(keyId: string) {
    const keys = await this.load(keyId);
    return keys ? exportPublicKeys(keys) : undefined;
  }

  public async sign(keyId: string, message: Uint8Array): Promise<Uint8Array> {
    const keys = await this.requireKeys(keyId);
    return new Uint8Array(
      await crypto.subtle.sign(
        { name: "ECDSA", hash: "SHA-256" },
        keys.signing.privateKey,
        toArrayBuffer(message),
      ),
    );
  }

  public async deriveSharedKey(
    keyId: string,
    peerAgreementPublicKey: JsonWebKey,
    context: string,
  ): Promise<CryptoKey> {
    if (!context) throw new Error("Key context is required");
    const keys = await this.requireKeys(keyId);
    const peer = await crypto.subtle.importKey(
      "jwk",
      peerAgreementPublicKey,
      { name: "ECDH", namedCurve: "P-256" },
      true,
      [],
    );
    const bits = await crypto.subtle.deriveBits(
      { name: "ECDH", public: peer },
      keys.agreement.privateKey,
      256,
    );
    const material = await crypto.subtle.importKey("raw", bits, "HKDF", false, [
      "deriveKey",
    ]);
    return crypto.subtle.deriveKey(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt: utf8("agentbridge/pairing/v1"),
        info: utf8(context),
      },
      material,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
  }

  public async delete(keyId: string): Promise<void> {
    const database = await this.open();
    try {
      await requestResult(
        database
          .transaction("keys", "readwrite")
          .objectStore("keys")
          .delete(keyId),
      );
    } finally {
      database.close();
    }
  }

  private async requireKeys(keyId: string): Promise<StoredKeySet> {
    const keys = await this.load(keyId);
    if (!keys) throw new Error("Unknown device identity");
    return keys;
  }

  private async load(keyId: string): Promise<StoredKeySet | undefined> {
    const database = await this.open();
    try {
      return (await requestResult(
        database.transaction("keys").objectStore("keys").get(keyId),
      )) as StoredKeySet | undefined;
    } finally {
      database.close();
    }
  }

  private async write(keys: StoredKeySet): Promise<void> {
    const database = await this.open();
    try {
      await requestResult(
        database.transaction("keys", "readwrite").objectStore("keys").add(keys),
      );
    } finally {
      database.close();
    }
  }

  private open(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const request = this.indexedDb.open(this.databaseName, 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains("keys")) {
          request.result.createObjectStore("keys", { keyPath: "keyId" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () =>
        reject(request.error ?? new Error("IndexedDB open failed"));
    });
  }
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error("IndexedDB operation failed"));
  });
}

async function exportPublicKeys(
  keys: Pick<StoredKeySet, "signing" | "agreement">,
) {
  return {
    signing: await crypto.subtle.exportKey("jwk", keys.signing.publicKey),
    agreement: await crypto.subtle.exportKey("jwk", keys.agreement.publicKey),
  };
}
