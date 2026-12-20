import { describe, expect, it } from "vitest";

import { webIdentity } from "./index.js";

describe("web foundation", () => {
  it("identifies the first client as a mobile-first PWA", () => {
    expect(webIdentity).toEqual({ kind: "pwa", mobileFirst: true });
  });
});
