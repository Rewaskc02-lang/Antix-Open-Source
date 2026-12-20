import { describe, expect, it } from "vitest";

import { relayIdentity } from "./index.js";

describe("relay foundation", () => {
  it("declares that relay content storage is ciphertext-only", () => {
    expect(relayIdentity).toEqual({ kind: "relay", storesPlaintext: false });
  });
});
