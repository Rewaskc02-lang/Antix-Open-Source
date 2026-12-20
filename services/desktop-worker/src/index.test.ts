import { describe, expect, it } from "vitest";

import { workerIdentity } from "./index.js";

describe("desktop worker foundation", () => {
  it("declares the outbound-only networking boundary", () => {
    expect(workerIdentity).toEqual({
      connectionDirection: "outbound-only",
      kind: "desktop-worker",
    });
  });
});
