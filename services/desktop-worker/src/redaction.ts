const bearerToken = /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/giu;
const secretAssignment =
  /\b(?:API[_-]?KEY|ACCESS[_-]?TOKEN|AUTH[_-]?TOKEN|PASSWORD|SECRET)\s*[:=]\s*[^\s,;]+/giu;
const privateKey =
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/gu;

export class SecretRedactor {
  readonly #knownSecrets: readonly string[];

  public constructor(knownSecrets: readonly string[]) {
    this.#knownSecrets = [
      ...new Set(knownSecrets.filter((secret) => secret.length >= 8)),
    ].sort((left, right) => right.length - left.length);
  }

  public redact(value: string): string {
    let redacted = value;
    for (const secret of this.#knownSecrets)
      redacted = redacted.replaceAll(secret, "[REDACTED]");
    return redacted
      .replace(privateKey, "[REDACTED]")
      .replace(bearerToken, "Bearer [REDACTED]")
      .replace(
        secretAssignment,
        (assignment) => `${assignment.split(/[:=]/u, 1)[0]}=[REDACTED]`,
      );
  }
}
