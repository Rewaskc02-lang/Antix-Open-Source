import { describe, expect, it } from "vitest";

import { findPlaintextCanaries } from "./plaintext-scan.js";
import {
  DeviceRevocationRegistry,
  SessionCipher,
  SessionKeyManager,
} from "./session.js";

describe("relay plaintext canary scan", () => {
  it("rejects a fixture that cannot be serialized", () => {
    expect(() => findPlaintextCanaries(undefined, ["canary"])).toThrow(
      "JSON serializable",
    );
  });

  it("finds plaintext in unsafe fixtures", () => {
    expect(
      findPlaintextCanaries({ accidentallyLogged: "PHASE4_SECRET_CANARY" }, [
        "PHASE4_SECRET_CANARY",
      ]),
    ).toEqual(["PHASE4_SECRET_CANARY"]);
  });

  it("finds no plaintext in encrypted relay-facing envelopes", async () => {
    const rotation = await new SessionKeyManager(
      "scan-session",
      new DeviceRevocationRegistry(),
    ).rotate([]);
    const sender = new SessionCipher({
      sessionId: "scan-session",
      keyId: rotation.keyId,
      localDeviceId: "desktop",
      expectedPeerDeviceId: "phone",
      key: rotation.localKey,
    });
    const canaries = [
      "PHASE4_PROMPT_CANARY",
      "PHASE4_RESPONSE_CANARY",
      "PHASE4_DIFF_CANARY",
    ];
    const fixture = await sender.encrypt({
      prompt: canaries[0],
      response: canaries[1],
      diff: canaries[2],
    });

    expect(findPlaintextCanaries(fixture, canaries)).toEqual([]);
  });
});
