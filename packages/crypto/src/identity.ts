import { base64UrlEncode, toArrayBuffer, utf8 } from "./encoding.js";

export interface DevicePublicKeys {
  signing: JsonWebKey;
  agreement: JsonWebKey;
}

export interface DeviceIdentity {
  deviceId: string;
  label: string;
  publicKeys: DevicePublicKeys;
}

/**
 * Platform adapters implement this boundary with opaque private-key handles.
 * Application callers can sign and derive, but can never request private bytes.
 */
export interface SecureKeyBackend {
  readonly kind: "macos-keychain" | "browser-indexeddb" | "memory";
  create(keyId: string): Promise<DevicePublicKeys>;
  publicKeys(keyId: string): Promise<DevicePublicKeys | undefined>;
  sign(keyId: string, message: Uint8Array): Promise<Uint8Array>;
  deriveSharedKey(
    keyId: string,
    peerAgreementPublicKey: JsonWebKey,
    context: string,
  ): Promise<CryptoKey>;
  delete(keyId: string): Promise<void>;
}

interface PrivateKeyPairSet {
  signing: CryptoKeyPair;
  agreement: CryptoKeyPair;
}

export class MemorySecureKeyBackend implements SecureKeyBackend {
  readonly kind = "memory" as const;
  readonly #keys = new Map<string, PrivateKeyPairSet>();

  async create(keyId: string): Promise<DevicePublicKeys> {
    if (this.#keys.has(keyId))
      throw new Error("Device identity already exists");

    // Web Crypto generateKey's extractable=false prevents private-key export.
    // https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/generateKey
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

    this.#keys.set(keyId, { signing, agreement });
    return exportPublicKeys({ signing, agreement });
  }

  async publicKeys(keyId: string): Promise<DevicePublicKeys | undefined> {
    const keys = this.#keys.get(keyId);
    return keys ? exportPublicKeys(keys) : undefined;
  }

  async sign(keyId: string, message: Uint8Array): Promise<Uint8Array> {
    const keys = this.requireKeys(keyId);
    const signature = await crypto.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" },
      keys.signing.privateKey,
      toArrayBuffer(message),
    );
    return new Uint8Array(signature);
  }

  async deriveSharedKey(
    keyId: string,
    peerAgreementPublicKey: JsonWebKey,
    context: string,
  ): Promise<CryptoKey> {
    if (context.length === 0) throw new Error("Key context is required");
    const keys = this.requireKeys(keyId);
    const peerPublicKey = await crypto.subtle.importKey(
      "jwk",
      peerAgreementPublicKey,
      { name: "ECDH", namedCurve: "P-256" },
      true,
      [],
    );
    const sharedBits = await crypto.subtle.deriveBits(
      { name: "ECDH", public: peerPublicKey },
      keys.agreement.privateKey,
      256,
    );
    const hkdfMaterial = await crypto.subtle.importKey(
      "raw",
      sharedBits,
      "HKDF",
      false,
      ["deriveKey"],
    );

    // The shared ECDH result is context-separated with HKDF before AES use.
    // https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/deriveKey
    return crypto.subtle.deriveKey(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt: utf8("agentbridge/pairing/v1"),
        info: utf8(context),
      },
      hkdfMaterial,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
  }

  async delete(keyId: string): Promise<void> {
    this.#keys.delete(keyId);
  }

  privateKeysAreNonExtractable(keyId: string): boolean {
    const keys = this.requireKeys(keyId);
    return (
      !keys.signing.privateKey.extractable &&
      !keys.agreement.privateKey.extractable
    );
  }

  private requireKeys(keyId: string): PrivateKeyPairSet {
    const keys = this.#keys.get(keyId);
    if (!keys) throw new Error("Unknown device identity");
    return keys;
  }
}

export class DeviceIdentityStore {
  readonly #identities = new Map<string, DeviceIdentity>();

  constructor(private readonly backend: SecureKeyBackend) {}

  async create(label: string): Promise<DeviceIdentity> {
    requireLabel(label);
    if (this.#identities.has(label))
      throw new Error("Device identity already exists");
    const publicKeys = await this.backend.create(label);
    const identity = {
      deviceId: await computeDeviceId(publicKeys),
      label,
      publicKeys,
    };
    this.#identities.set(label, identity);
    return cloneIdentity(identity);
  }

  async load(label: string): Promise<DeviceIdentity | undefined> {
    const identity = this.#identities.get(label);
    if (!identity) return undefined;
    if (!(await this.backend.publicKeys(label))) return undefined;
    return cloneIdentity(identity);
  }

  sign(label: string, message: Uint8Array): Promise<Uint8Array> {
    return this.backend.sign(label, message);
  }

  deriveSharedKey(
    label: string,
    peerAgreementPublicKey: JsonWebKey,
    context: string,
  ): Promise<CryptoKey> {
    return this.backend.deriveSharedKey(label, peerAgreementPublicKey, context);
  }

  async delete(label: string): Promise<void> {
    this.#identities.delete(label);
    await this.backend.delete(label);
  }
}

export async function verifyDeviceSignature(
  publicKey: JsonWebKey,
  message: Uint8Array,
  signature: Uint8Array,
): Promise<boolean> {
  const key = await crypto.subtle.importKey(
    "jwk",
    publicKey,
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["verify"],
  );
  return crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    toArrayBuffer(signature),
    toArrayBuffer(message),
  );
}

async function exportPublicKeys(
  keys: PrivateKeyPairSet,
): Promise<DevicePublicKeys> {
  return {
    signing: await crypto.subtle.exportKey("jwk", keys.signing.publicKey),
    agreement: await crypto.subtle.exportKey("jwk", keys.agreement.publicKey),
  };
}

export async function computeDeviceId(
  publicKeys: DevicePublicKeys,
): Promise<string> {
  const canonical = JSON.stringify({
    agreement: publicJwkFields(publicKeys.agreement),
    signing: publicJwkFields(publicKeys.signing),
  });
  const digest = await crypto.subtle.digest("SHA-256", utf8(canonical));
  return base64UrlEncode(new Uint8Array(digest).slice(0, 16));
}

function publicJwkFields(key: JsonWebKey) {
  return { crv: key.crv, kty: key.kty, x: key.x, y: key.y };
}

function cloneIdentity(identity: DeviceIdentity): DeviceIdentity {
  return structuredClone(identity);
}

function requireLabel(label: string): void {
  if (label.length === 0 || label.length > 128) {
    throw new Error("Device label must be 1-128 characters");
  }
}
