import { base64UrlDecode, base64UrlEncode, utf8 } from "./encoding.js";
import {
  computeDeviceId,
  type DeviceIdentity,
  type DeviceIdentityStore,
} from "./identity.js";

export const PAIRING_VERSION = "1" as const;
const DEFAULT_TTL_MS = 2 * 60 * 1000;
const MAX_TTL_MS = 5 * 60 * 1000;

export interface PairingOffer {
  version: typeof PAIRING_VERSION;
  relayUrl: string;
  token: string;
  expiresAt: string;
  desktop: DeviceIdentity;
}

export interface PairingResponse {
  version: typeof PAIRING_VERSION;
  token: string;
  phone: DeviceIdentity;
}

export interface PreparedPairing {
  response: PairingResponse;
  verificationCode: string;
  sharedKey: CryptoKey;
}

export interface CompletedPairing {
  peer: DeviceIdentity;
  verificationCode: string;
  sharedKey: CryptoKey;
}

export class DesktopPairingCoordinator {
  readonly #offers = new Map<string, PairingOffer>();
  readonly #usedTokens = new Set<string>();

  constructor(
    private readonly identities: DeviceIdentityStore,
    private readonly identityLabel: string,
  ) {}

  async createOffer(
    relayUrl: string,
    now: Date,
    ttlMs = DEFAULT_TTL_MS,
  ): Promise<PairingOffer> {
    validateNow(now);
    const safeRelayUrl = validateRelayUrl(relayUrl);
    if (!Number.isSafeInteger(ttlMs) || ttlMs < 1 || ttlMs > MAX_TTL_MS) {
      throw new Error("Pairing TTL must be between 1 ms and 5 minutes");
    }
    const desktop = await this.identities.load(this.identityLabel);
    if (!desktop) throw new Error("Unknown desktop identity");

    // getRandomValues provides cryptographically strong random bytes.
    // https://developer.mozilla.org/en-US/docs/Web/API/Crypto/getRandomValues
    const token = base64UrlEncode(crypto.getRandomValues(new Uint8Array(32)));
    const offer: PairingOffer = {
      version: PAIRING_VERSION,
      relayUrl: safeRelayUrl,
      token,
      expiresAt: new Date(now.valueOf() + ttlMs).toISOString(),
      desktop,
    };
    this.#offers.set(token, structuredClone(offer));
    return structuredClone(offer);
  }

  async complete(
    offer: PairingOffer,
    response: PairingResponse,
    confirmedVerificationCode: string,
    now: Date,
  ): Promise<CompletedPairing> {
    validateNow(now);
    if (this.#usedTokens.has(offer.token)) {
      throw new Error("Pairing token was already used");
    }
    const storedOffer = this.#offers.get(offer.token);
    if (!storedOffer || JSON.stringify(storedOffer) !== JSON.stringify(offer)) {
      throw new Error("Unknown or changed pairing offer");
    }
    assertNotExpired(offer, now);
    validateResponse(response);
    if (response.token !== offer.token) {
      throw new Error("Pairing response does not match the offer");
    }
    await assertIdentityFingerprint(offer.desktop);
    await assertIdentityFingerprint(response.phone);

    const verificationCode = await pairingVerificationCode(
      offer.token,
      offer.desktop,
      response.phone,
    );
    if (!constantTimeEqual(verificationCode, confirmedVerificationCode)) {
      throw new Error("Verification code does not match");
    }

    const sharedKey = await this.identities.deriveSharedKey(
      this.identityLabel,
      response.phone.publicKeys.agreement,
      pairingContext(offer.token),
    );
    this.#usedTokens.add(offer.token);
    this.#offers.delete(offer.token);
    return {
      peer: structuredClone(response.phone),
      verificationCode,
      sharedKey,
    };
  }
}

export async function preparePairingResponse(
  offer: PairingOffer,
  identities: DeviceIdentityStore,
  identityLabel: string,
  now: Date,
): Promise<PreparedPairing> {
  validateNow(now);
  validateOffer(offer);
  assertNotExpired(offer, now);
  await assertIdentityFingerprint(offer.desktop);
  const phone = await identities.load(identityLabel);
  if (!phone) throw new Error("Unknown phone identity");
  const response: PairingResponse = {
    version: PAIRING_VERSION,
    token: offer.token,
    phone,
  };
  return {
    response,
    verificationCode: await pairingVerificationCode(
      offer.token,
      offer.desktop,
      phone,
    ),
    sharedKey: await identities.deriveSharedKey(
      identityLabel,
      offer.desktop.publicKeys.agreement,
      pairingContext(offer.token),
    ),
  };
}

export function serializePairingQr(offer: PairingOffer): string {
  validateOffer(offer);
  return JSON.stringify(offer);
}

export function parsePairingQr(value: string): PairingOffer {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error("Invalid pairing QR payload");
  }
  validateOffer(parsed);
  return structuredClone(parsed);
}

async function pairingVerificationCode(
  token: string,
  desktop: DeviceIdentity,
  phone: DeviceIdentity,
): Promise<string> {
  const canonical = JSON.stringify({
    desktop: canonicalIdentity(desktop),
    phone: canonicalIdentity(phone),
    token,
    version: PAIRING_VERSION,
  });
  const digest = new Uint8Array(
    await crypto.subtle.digest("SHA-256", utf8(canonical)),
  );
  const number =
    (((digest[0] ?? 0) << 24) |
      ((digest[1] ?? 0) << 16) |
      ((digest[2] ?? 0) << 8) |
      (digest[3] ?? 0)) >>>
    0;
  return String(number % 1_000_000).padStart(6, "0");
}

function validateOffer(value: unknown): asserts value is PairingOffer {
  const offer = exactRecord(value, [
    "version",
    "relayUrl",
    "token",
    "expiresAt",
    "desktop",
  ]);
  if (offer.version !== PAIRING_VERSION) {
    throw new Error("Unsupported pairing version");
  }
  if (typeof offer.relayUrl !== "string") throw new Error("Invalid relay URL");
  validateRelayUrl(offer.relayUrl);
  if (typeof offer.token !== "string") throw new Error("Invalid pairing token");
  if (base64UrlDecode(offer.token).byteLength !== 32) {
    throw new Error("Invalid pairing token");
  }
  if (typeof offer.expiresAt !== "string" || !isIsoTimestamp(offer.expiresAt)) {
    throw new Error("Invalid pairing expiry");
  }
  validateIdentity(offer.desktop, "desktop");
}

function validateResponse(value: unknown): asserts value is PairingResponse {
  const response = exactRecord(value, ["version", "token", "phone"]);
  if (response.version !== PAIRING_VERSION) {
    throw new Error("Unsupported pairing version");
  }
  if (typeof response.token !== "string") {
    throw new Error("Invalid pairing response token");
  }
  validateIdentity(response.phone, "phone");
}

async function assertIdentityFingerprint(
  identity: DeviceIdentity,
): Promise<void> {
  const expected = await computeDeviceId(identity.publicKeys);
  if (!constantTimeEqual(expected, identity.deviceId)) {
    throw new Error("Device identity does not match its public keys");
  }
}

function validateIdentity(
  value: unknown,
  expectedLabel: "desktop" | "phone",
): asserts value is DeviceIdentity {
  const identity = exactRecord(value, ["deviceId", "label", "publicKeys"]);
  if (
    typeof identity.deviceId !== "string" ||
    identity.deviceId.length === 0 ||
    typeof identity.label !== "string" ||
    identity.label.length === 0
  ) {
    throw new Error(`Invalid ${expectedLabel} identity`);
  }
  const publicKeys = exactRecord(identity.publicKeys, ["signing", "agreement"]);
  validatePublicJwk(publicKeys.signing);
  validatePublicJwk(publicKeys.agreement);
}

function validatePublicJwk(value: unknown): asserts value is JsonWebKey {
  const key = exactRecord(value, ["crv", "ext", "key_ops", "kty", "x", "y"]);
  if ("d" in key)
    throw new Error("Pairing payload contains private key material");
  if (
    key.kty !== "EC" ||
    key.crv !== "P-256" ||
    typeof key.x !== "string" ||
    typeof key.y !== "string"
  ) {
    throw new Error("Invalid pairing public key");
  }
}

function exactRecord(
  value: unknown,
  expectedKeys: readonly string[],
): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Pairing value must be an object");
  }
  const record = value as Record<string, unknown>;
  const actual = Object.keys(record).sort();
  const expected = [...expectedKeys].sort();
  if (
    actual.length !== expected.length ||
    actual.some((key, index) => key !== expected[index])
  ) {
    if (actual.includes("d")) {
      throw new Error("Pairing payload contains private key material");
    }
    throw new Error("Pairing value contains missing or unknown fields");
  }
  return record;
}

function validateRelayUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Invalid relay URL");
  }
  if (
    url.protocol !== "https:" ||
    url.username !== "" ||
    url.password !== "" ||
    url.pathname !== "/" ||
    url.search !== "" ||
    url.hash !== ""
  ) {
    throw new Error("Unsafe relay URL");
  }
  return url.origin;
}

function assertNotExpired(offer: PairingOffer, now: Date): void {
  if (now.valueOf() >= Date.parse(offer.expiresAt)) {
    throw new Error("Pairing offer has expired");
  }
}

function validateNow(now: Date): void {
  if (Number.isNaN(now.valueOf())) throw new Error("Invalid current time");
}

function isIsoTimestamp(value: string): boolean {
  const date = new Date(value);
  return !Number.isNaN(date.valueOf()) && date.toISOString() === value;
}

function pairingContext(token: string): string {
  return `agentbridge/pairing/v1/${token}`;
}

function canonicalIdentity(identity: DeviceIdentity) {
  return {
    deviceId: identity.deviceId,
    agreement: canonicalJwk(identity.publicKeys.agreement),
    signing: canonicalJwk(identity.publicKeys.signing),
  };
}

function canonicalJwk(key: JsonWebKey) {
  return { crv: key.crv, kty: key.kty, x: key.x, y: key.y };
}

function constantTimeEqual(left: string, right: string): boolean {
  const length = Math.max(left.length, right.length);
  let difference = left.length ^ right.length;
  for (let index = 0; index < length; index += 1) {
    difference |=
      (left.charCodeAt(index) || 0) ^ (right.charCodeAt(index) || 0);
  }
  return difference === 0;
}
