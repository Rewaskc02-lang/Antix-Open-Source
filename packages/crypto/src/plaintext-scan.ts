export function findPlaintextCanaries(
  relayFacingValue: unknown,
  canaries: readonly string[],
): string[] {
  const serialized = JSON.stringify(relayFacingValue);
  if (typeof serialized !== "string") {
    throw new Error("Relay fixture must be JSON serializable");
  }
  return canaries.filter(
    (canary) => canary.length > 0 && serialized.includes(canary),
  );
}
