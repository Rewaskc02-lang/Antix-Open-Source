import {
  base64UrlDecode,
  base64UrlEncode,
  toArrayBuffer,
  utf8,
} from "./encoding.js";

export const ENCRYPTION_VERSION = "1" as const;
const MAX_PLAINTEXT_BYTES = 1024 * 1024;
const REPLAY_WINDOW_SIZE = 1024;

export interface EncryptedEnvelope {
  version: typeof ENCRYPTION_VERSION;
  sessionId: string;
  keyId: string;
  senderDeviceId: string;
  sequence: number;
  nonce: string;
  ciphertext: string;
}

export interface WrappedSessionKey {
  version: typeof ENCRYPTION_VERSION;
  sessionId: string;
  keyId: string;
  recipientDeviceId: string;
  nonce: string;
  wrappedKey: string;
}

export interface SessionKeyRecipient {
  deviceId: string;
  wrappingKey: CryptoKey;
}

export interface SessionKeyRotation {
  keyId: string;
  localKey: CryptoKey;
  wrappedKeys: ReadonlyMap<string, WrappedSessionKey>;
}

export class DeviceRevocationRegistry {
  readonly #revoked = new Set<string>();

  revoke(deviceId: string): void {
    requireIdentifier(deviceId, "deviceId");
    this.#revoked.add(deviceId);
  }

  isRevoked(deviceId: string): boolean {
    return this.#revoked.has(deviceId);
  }
}

export class SessionKeyManager {
  constructor(
    private readonly sessionId: string,
    private readonly revocations: DeviceRevocationRegistry,
  ) {
    requireIdentifier(sessionId, "sessionId");
  }

  async rotate(
    recipients: readonly SessionKeyRecipient[],
  ): Promise<SessionKeyRotation> {
    const recipientIds = new Set<string>();
    for (const recipient of recipients) {
      requireIdentifier(recipient.deviceId, "recipient deviceId");
      if (recipientIds.has(recipient.deviceId)) {
        throw new Error("Duplicate session-key recipient");
      }
      recipientIds.add(recipient.deviceId);
    }

    const keyId = base64UrlEncode(crypto.getRandomValues(new Uint8Array(16)));
    const rawKey = crypto.getRandomValues(new Uint8Array(32));
    try {
      const localKey = await importSessionKey(rawKey);
      const wrappedKeys = new Map<string, WrappedSessionKey>();
      for (const recipient of recipients) {
        if (this.revocations.isRevoked(recipient.deviceId)) continue;
        wrappedKeys.set(
          recipient.deviceId,
          await wrapSessionKey(
            rawKey,
            recipient.wrappingKey,
            this.sessionId,
            keyId,
            recipient.deviceId,
          ),
        );
      }
      return { keyId, localKey, wrappedKeys };
    } finally {
      rawKey.fill(0);
    }
  }
}

export interface SessionCipherOptions {
  sessionId: string;
  keyId: string;
  localDeviceId: string;
  expectedPeerDeviceId: string;
  key: CryptoKey;
}

export class SessionCipher {
  readonly #seenSequences = new Set<number>();
  #highestReceivedSequence = 0;
  #nextSequence = 1;

  constructor(private readonly options: SessionCipherOptions) {
    requireIdentifier(options.sessionId, "sessionId");
    requireIdentifier(options.keyId, "keyId");
    requireIdentifier(options.localDeviceId, "localDeviceId");
    requireIdentifier(options.expectedPeerDeviceId, "expectedPeerDeviceId");
    assertAesKey(options.key);
  }

  async encrypt(value: unknown): Promise<EncryptedEnvelope> {
    const serialized = JSON.stringify(value);
    if (typeof serialized !== "string") {
      throw new Error("Encrypted payload must be JSON serializable");
    }
    const plaintext = utf8(serialized);
    if (plaintext.byteLength > MAX_PLAINTEXT_BYTES) {
      throw new Error("Plaintext exceeds the maximum encrypted frame size");
    }
    const sequence = this.#nextSequence++;
    // AES-GCM requires a unique IV for every encryption with a key; 96 bits is
    // the recommended size. https://developer.mozilla.org/en-US/docs/Web/API/AesGcmParams
    const nonce = crypto.getRandomValues(new Uint8Array(12));
    const metadata = {
      version: ENCRYPTION_VERSION,
      sessionId: this.options.sessionId,
      keyId: this.options.keyId,
      senderDeviceId: this.options.localDeviceId,
      sequence,
    };
    try {
      const ciphertext = await crypto.subtle.encrypt(
        {
          name: "AES-GCM",
          iv: nonce,
          additionalData: aad(metadata),
          tagLength: 128,
        },
        this.options.key,
        plaintext,
      );
      return {
        ...metadata,
        nonce: base64UrlEncode(nonce),
        ciphertext: base64UrlEncode(ciphertext),
      };
    } finally {
      plaintext.fill(0);
    }
  }

  async decrypt(envelopeValue: unknown): Promise<unknown> {
    const envelope = parseEncryptedEnvelope(envelopeValue);
    if (
      envelope.sessionId !== this.options.sessionId ||
      envelope.keyId !== this.options.keyId ||
      envelope.senderDeviceId !== this.options.expectedPeerDeviceId
    ) {
      throw new Error("Encrypted envelope does not match this session");
    }
    if (this.#seenSequences.has(envelope.sequence)) {
      throw new Error("Replay detected");
    }
    if (
      envelope.sequence <=
      this.#highestReceivedSequence - REPLAY_WINDOW_SIZE
    ) {
      throw new Error("Replay window exceeded");
    }

    let plaintext: ArrayBuffer;
    try {
      plaintext = await crypto.subtle.decrypt(
        {
          name: "AES-GCM",
          iv: base64UrlDecode(envelope.nonce),
          additionalData: aad(envelope),
          tagLength: 128,
        },
        this.options.key,
        base64UrlDecode(envelope.ciphertext),
      );
    } catch {
      throw new Error("Decryption failed");
    }

    const plaintextBytes = new Uint8Array(plaintext);
    try {
      const decoded: unknown = JSON.parse(
        new TextDecoder("utf-8", { fatal: true }).decode(plaintextBytes),
      );
      this.recordSequence(envelope.sequence);
      return decoded;
    } catch {
      throw new Error("Decrypted payload is invalid");
    } finally {
      plaintextBytes.fill(0);
    }
  }

  private recordSequence(sequence: number): void {
    this.#seenSequences.add(sequence);
    this.#highestReceivedSequence = Math.max(
      this.#highestReceivedSequence,
      sequence,
    );
    const oldestAllowed =
      this.#highestReceivedSequence - REPLAY_WINDOW_SIZE + 1;
    for (const seen of this.#seenSequences) {
      if (seen < oldestAllowed) this.#seenSequences.delete(seen);
    }
  }
}

export async function unwrapSessionKey(
  wrappedValue: unknown,
  wrappingKey: CryptoKey,
  expectedRecipientDeviceId: string,
  revocations: DeviceRevocationRegistry,
): Promise<CryptoKey> {
  const wrapped = parseWrappedSessionKey(wrappedValue);
  if (wrapped.recipientDeviceId !== expectedRecipientDeviceId) {
    throw new Error("Wrapped key belongs to another device");
  }
  if (revocations.isRevoked(expectedRecipientDeviceId)) {
    throw new Error("Device is revoked");
  }
  assertAesKey(wrappingKey);

  let rawKey: ArrayBuffer;
  try {
    rawKey = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: base64UrlDecode(wrapped.nonce),
        additionalData: wrappedKeyAad(wrapped),
        tagLength: 128,
      },
      wrappingKey,
      base64UrlDecode(wrapped.wrappedKey),
    );
  } catch {
    throw new Error("Session key unwrap failed");
  }
  if (rawKey.byteLength !== 32)
    throw new Error("Invalid unwrapped session key");
  const rawKeyBytes = new Uint8Array(rawKey);
  try {
    return await importSessionKey(rawKeyBytes);
  } finally {
    rawKeyBytes.fill(0);
  }
}

async function wrapSessionKey(
  rawKey: Uint8Array,
  wrappingKey: CryptoKey,
  sessionId: string,
  keyId: string,
  recipientDeviceId: string,
): Promise<WrappedSessionKey> {
  assertAesKey(wrappingKey);
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const metadata = {
    version: ENCRYPTION_VERSION,
    sessionId,
    keyId,
    recipientDeviceId,
  };
  const wrappedKey = await crypto.subtle.encrypt(
    {
      name: "AES-GCM",
      iv: nonce,
      additionalData: wrappedKeyAad(metadata),
      tagLength: 128,
    },
    wrappingKey,
    toArrayBuffer(rawKey),
  );
  return {
    ...metadata,
    nonce: base64UrlEncode(nonce),
    wrappedKey: base64UrlEncode(wrappedKey),
  };
}

function importSessionKey(rawKey: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    toArrayBuffer(rawKey),
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

function parseEncryptedEnvelope(value: unknown): EncryptedEnvelope {
  const envelope = exactRecord(value, [
    "version",
    "sessionId",
    "keyId",
    "senderDeviceId",
    "sequence",
    "nonce",
    "ciphertext",
  ]);
  if (envelope.version !== ENCRYPTION_VERSION) {
    throw new Error("Unsupported encrypted-envelope version");
  }
  const sessionId = identifier(envelope.sessionId, "sessionId");
  const keyId = identifier(envelope.keyId, "keyId");
  const senderDeviceId = identifier(envelope.senderDeviceId, "senderDeviceId");
  if (
    !Number.isSafeInteger(envelope.sequence) ||
    Number(envelope.sequence) < 1
  ) {
    throw new Error("Invalid encrypted-envelope sequence");
  }
  const nonce = encodedBytes(envelope.nonce, 12, "nonce");
  const ciphertext = encodedBytes(envelope.ciphertext, undefined, "ciphertext");
  if (base64UrlDecode(ciphertext).byteLength < 16) {
    throw new Error("Invalid encrypted-envelope ciphertext");
  }
  return {
    version: ENCRYPTION_VERSION,
    sessionId,
    keyId,
    senderDeviceId,
    sequence: Number(envelope.sequence),
    nonce,
    ciphertext,
  };
}

function parseWrappedSessionKey(value: unknown): WrappedSessionKey {
  const wrapped = exactRecord(value, [
    "version",
    "sessionId",
    "keyId",
    "recipientDeviceId",
    "nonce",
    "wrappedKey",
  ]);
  if (wrapped.version !== ENCRYPTION_VERSION) {
    throw new Error("Unsupported wrapped-key version");
  }
  return {
    version: ENCRYPTION_VERSION,
    sessionId: identifier(wrapped.sessionId, "sessionId"),
    keyId: identifier(wrapped.keyId, "keyId"),
    recipientDeviceId: identifier(
      wrapped.recipientDeviceId,
      "recipientDeviceId",
    ),
    nonce: encodedBytes(wrapped.nonce, 12, "nonce"),
    wrappedKey: encodedBytes(wrapped.wrappedKey, 48, "wrappedKey"),
  };
}

function aad(metadata: {
  version: string;
  sessionId: string;
  keyId: string;
  senderDeviceId: string;
  sequence: number;
}): Uint8Array<ArrayBuffer> {
  return utf8(
    JSON.stringify({
      keyId: metadata.keyId,
      senderDeviceId: metadata.senderDeviceId,
      sequence: metadata.sequence,
      sessionId: metadata.sessionId,
      version: metadata.version,
    }),
  );
}

function wrappedKeyAad(metadata: {
  version: string;
  sessionId: string;
  keyId: string;
  recipientDeviceId: string;
}): Uint8Array<ArrayBuffer> {
  return utf8(
    JSON.stringify({
      keyId: metadata.keyId,
      recipientDeviceId: metadata.recipientDeviceId,
      sessionId: metadata.sessionId,
      version: metadata.version,
    }),
  );
}

function exactRecord(
  value: unknown,
  expectedKeys: readonly string[],
): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Encrypted value must be an object");
  }
  const record = value as Record<string, unknown>;
  const actual = Object.keys(record).sort();
  const expected = [...expectedKeys].sort();
  if (
    actual.length !== expected.length ||
    actual.some((key, index) => key !== expected[index])
  ) {
    throw new Error("Encrypted value contains missing or unknown fields");
  }
  return record;
}

function encodedBytes(
  value: unknown,
  expectedLength: number | undefined,
  field: string,
): string {
  if (typeof value !== "string") throw new Error(`Invalid ${field}`);
  const bytes = base64UrlDecode(value);
  if (expectedLength !== undefined && bytes.byteLength !== expectedLength) {
    throw new Error(`Invalid ${field}`);
  }
  return value;
}

function identifier(value: unknown, field: string): string {
  if (typeof value !== "string") throw new Error(`Invalid ${field}`);
  requireIdentifier(value, field);
  return value;
}

function requireIdentifier(value: string, field: string): void {
  if (value.length === 0 || value.length > 128) {
    throw new Error(`${field} must be 1-128 characters`);
  }
}

function assertAesKey(key: CryptoKey): void {
  if (key.algorithm.name !== "AES-GCM" || key.type !== "secret") {
    throw new Error("Expected an AES-GCM secret key");
  }
}
