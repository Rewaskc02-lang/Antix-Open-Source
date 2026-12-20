import { createPublicKey } from "node:crypto";
import { decodeJwt, verifyJwt } from "@clerk/backend/jwt";

export interface ExternalIdentity {
  readonly provider: "clerk";
  readonly subject: string;
}

export interface IdentityVerifier {
  verify(token: string): Promise<ExternalIdentity>;
}

interface VerificationOptions {
  readonly jwtKey: string;
  readonly authorizedParties: readonly string[];
}

type VerifyToken = (
  token: string,
  options: VerificationOptions,
) => Promise<unknown>;

interface ClerkVerifierOptions extends VerificationOptions {
  readonly verify?: VerifyToken;
}

type ClerkEnvironment = Readonly<Record<string, string | undefined>>;

export function createClerkIdentityVerifier(
  options: ClerkVerifierOptions,
): IdentityVerifier {
  const jwtKey = requireNonEmpty(options.jwtKey, "CLERK_JWT_KEY");
  const authorizedParties = validateAuthorizedParties(
    options.authorizedParties,
  );
  const verify: VerifyToken =
    options.verify ?? createSessionTokenVerifier(jwtKey);

  return {
    async verify(token: string): Promise<ExternalIdentity> {
      const sessionToken = requireNonEmpty(token, "session token");
      const payload = await verify(sessionToken, { jwtKey, authorizedParties });
      const subject =
        typeof payload === "object" && payload !== null && "sub" in payload
          ? (payload as { readonly sub?: unknown }).sub
          : undefined;

      if (
        typeof subject !== "string" ||
        subject.length === 0 ||
        subject.length > 256
      ) {
        throw new Error("Clerk token contains an invalid subject");
      }

      return { provider: "clerk", subject };
    },
  };
}

function createSessionTokenVerifier(jwtKey: string): VerifyToken {
  // Clerk's PEM shortcut assumes a fixed-size RSA key. Import the full SPKI
  // with Node, then let Clerk validate the JWT using the actual RSA parameters.
  const key = createPublicKey(jwtKey).export({ format: "jwk" });
  if (key.kty !== "RSA" || !key.n || !key.e) {
    throw new Error("CLERK_JWT_KEY must be an RSA public key");
  }
  const rsaKey = { kty: "RSA", n: key.n, e: key.e, alg: "RS256" };
  return async (token, { authorizedParties }) => {
    const { header } = decodeJwt(token);
    if (header.alg !== "RS256" || header.cat !== "cl_B7d4PD111AAA") {
      throw new Error("Expected a Clerk session token");
    }
    const payload = await verifyJwt(token, {
      key: rsaKey,
      authorizedParties: [...authorizedParties],
    });
    if (
      typeof payload.azp !== "string" ||
      !authorizedParties.includes(payload.azp)
    ) {
      throw new Error("Clerk token is missing an authorized origin");
    }
    return payload;
  };
}

export function clerkIdentityVerifierFromEnvironment(
  environment: ClerkEnvironment = process.env,
): IdentityVerifier | undefined {
  const jwtKey = environment.CLERK_JWT_KEY?.trim();
  const partiesValue = environment.CLERK_AUTHORIZED_PARTIES?.trim();

  if (!jwtKey && !partiesValue) return undefined;
  if (!jwtKey) throw new Error("CLERK_JWT_KEY is required");
  if (!partiesValue) throw new Error("CLERK_AUTHORIZED_PARTIES is required");

  return createClerkIdentityVerifier({
    jwtKey,
    authorizedParties: partiesValue.split(",").map((party) => party.trim()),
  });
}

function validateAuthorizedParties(
  parties: readonly string[],
): readonly string[] {
  if (parties.length === 0) {
    throw new Error("CLERK_AUTHORIZED_PARTIES must contain HTTPS origins");
  }

  return parties.map((party) => {
    let url: URL;
    try {
      url = new URL(party);
    } catch {
      throw new Error("CLERK_AUTHORIZED_PARTIES must contain HTTPS origins");
    }

    if (
      url.protocol !== "https:" ||
      url.origin !== party ||
      url.username ||
      url.password
    ) {
      throw new Error("CLERK_AUTHORIZED_PARTIES must contain HTTPS origins");
    }
    return url.origin;
  });
}

function requireNonEmpty(value: string, name: string): string {
  const normalized = value.trim();
  if (!normalized) throw new Error(`${name} is required`);
  return normalized;
}
