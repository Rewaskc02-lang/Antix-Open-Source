import { generateKeyPairSync, sign } from "node:crypto";

import { describe, expect, it, vi } from "vitest";

import {
  clerkIdentityVerifierFromEnvironment,
  createClerkIdentityVerifier,
} from "./clerk-identity.js";

describe("Clerk identity verifier", () => {
  it("extracts the subject from a session token verified by the Clerk SDK", async () => {
    const { privateKey, publicKey } = generateKeyPairSync("rsa", {
      modulusLength: 3072,
    });
    const origin = "https://antix.example";
    const now = Math.floor(Date.now() / 1000);
    const encode = (value: object) =>
      Buffer.from(JSON.stringify(value)).toString("base64url");
    const verifier = createClerkIdentityVerifier({
      jwtKey: publicKey.export({ type: "spki", format: "pem" }).toString(),
      authorizedParties: [origin],
    });
    const tokenFor = (azp: string) => {
      const input = [
        encode({
          alg: "RS256",
          typ: "JWT",
          kid: "test-key",
          cat: "cl_B7d4PD111AAA",
        }),
        encode({ sub: "user_test", azp, iat: now, nbf: now, exp: now + 60 }),
      ].join(".");
      const signature = sign("RSA-SHA256", Buffer.from(input), privateKey);
      return input + "." + signature.toString("base64url");
    };
    await expect(verifier.verify(tokenFor(origin))).resolves.toEqual({
      provider: "clerk",
      subject: "user_test",
    });
    await expect(
      verifier.verify(tokenFor("https://other.example")),
    ).rejects.toMatchObject({
      reason: "token-invalid-authorized-parties",
    });
  });
  it("verifies session tokens with a public key and authorized origins", async () => {
    const verify = vi.fn(async () => ({ sub: "user_clerk_123" }));
    const verifier = createClerkIdentityVerifier({
      jwtKey: "-----BEGIN PUBLIC KEY-----\ntest\n-----END PUBLIC KEY-----",
      authorizedParties: ["https://antix.example"],
      verify,
    });

    await expect(verifier.verify("session-token")).resolves.toEqual({
      provider: "clerk",
      subject: "user_clerk_123",
    });
    expect(verify).toHaveBeenCalledWith(
      "session-token",
      expect.objectContaining({
        jwtKey: expect.stringContaining("BEGIN PUBLIC KEY"),
        authorizedParties: ["https://antix.example"],
      }),
    );
  });

  it("rejects verified payloads without a bounded subject", async () => {
    const verifier = createClerkIdentityVerifier({
      jwtKey: "public-key",
      authorizedParties: ["https://antix.example"],
      verify: async () => ({ sub: "" }),
    });
    await expect(verifier.verify("session-token")).rejects.toThrow(
      "invalid subject",
    );
  });

  it("requires complete fail-closed environment configuration", () => {
    expect(clerkIdentityVerifierFromEnvironment({})).toBeUndefined();
    expect(() =>
      clerkIdentityVerifierFromEnvironment({ CLERK_JWT_KEY: "key" }),
    ).toThrow("CLERK_AUTHORIZED_PARTIES");
    expect(() =>
      clerkIdentityVerifierFromEnvironment({
        CLERK_JWT_KEY: "key",
        CLERK_AUTHORIZED_PARTIES: "http://antix.example",
      }),
    ).toThrow("HTTPS origins");
    expect(
      clerkIdentityVerifierFromEnvironment({
        CLERK_JWT_KEY: generateKeyPairSync("rsa", { modulusLength: 2048 })
          .publicKey.export({ type: "spki", format: "pem" })
          .toString(),
        CLERK_AUTHORIZED_PARTIES: "https://antix.example",
      }),
    ).toBeDefined();
  });
});
