# Cryptography and Key Recovery

**Status:** Phase 4 security contract

## Cryptographic Profile

AgentBridge uses the Web Crypto API available in Node.js 24 and supported secure
browser contexts. It does not implement cryptographic algorithms itself.

- Device signatures: ECDSA using P-256 and SHA-256
- Device agreement: ECDH using P-256
- Key derivation: HKDF using SHA-256 and protocol-specific context
- Session encryption and key wrapping: AES-256-GCM with 128-bit tags
- Nonces: fresh 96-bit random values for every AES-GCM operation
- Pairing tokens: 256 cryptographically random bits, single use, maximum
  lifetime of five minutes

AES-GCM routing metadata is authenticated as additional data. Changing the
session, key, sender, recipient, or sequence therefore causes decryption to
fail. Received envelopes are tracked and a second delivery is rejected as a
replay.

Official references:

- [Node.js 24 Web Crypto API](https://nodejs.org/download/release/v24.15.0/docs/api/webcrypto.html)
- [Web Crypto `deriveKey`](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/deriveKey)
- [AES-GCM parameters and IV requirements](https://developer.mozilla.org/en-US/docs/Web/API/AesGcmParams)
- [Cryptographically strong random values](https://developer.mozilla.org/en-US/docs/Web/API/Crypto/getRandomValues)
- [`CryptoKey` structured cloning](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Structured_clone_algorithm)

## Private-Key Boundary

Application code receives public identity data and opaque `sign` and
`deriveSharedKey` operations. It cannot request private key bytes. Generated
private and session keys are non-extractable `CryptoKey` objects.

The production macOS backend must implement the existing opaque backend contract
using Keychain or Secure Enclave handles. The production PWA backend must store
non-extractable `CryptoKey` handles in IndexedDB through structured cloning. The
browser backend must fail closed unless all of these are available:

- Secure HTTPS context
- Web Crypto
- IndexedDB
- `CryptoKey` structured cloning

Phase 4 provides and tests these boundaries. The platform-specific persistence
adapters are integrated with the macOS worker and PWA in their later phases.

## Pairing and Recovery

The QR payload contains only protocol metadata, the HTTPS relay origin, an
expiring one-time token, and public device identity material. Both devices
derive the same shared key and independently display a six-digit verification
code derived from the token and both public identities. Trust is saved only
after the user confirms that the codes match.

There is intentionally no private-key backup or recovery endpoint:

- Clearing browser site data destroys the browser identity and requires
  re-pairing.
- Losing a phone requires revoking that device from a trusted device and
  rotating session keys.
- Losing the Mac's Keychain identity requires creating a new identity and
  re-pairing every device.
- A revoked device is excluded from future wrapped session keys. Previously
  obtained plaintext cannot be recalled.

## Review Requirement

Web Crypto is a low-level API and secure key management depends on the complete
system. This design must receive an independent specialist security review
before a public or production release.
