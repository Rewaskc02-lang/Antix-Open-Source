import { describe, expect, it } from "vitest";

import { CapabilityRegistry, UnsupportedCapabilityError } from "./adapter.js";

describe("CapabilityRegistry", () => {
  it("allows only declared capabilities", () => {
    const capabilities = new CapabilityRegistry(["streaming", "cancellation"]);

    expect(capabilities.supports("streaming")).toBe(true);
    expect(capabilities.supports("approvals")).toBe(false);
    expect(() => capabilities.require("approvals")).toThrow(
      UnsupportedCapabilityError,
    );
  });

  it("rejects duplicate capability declarations", () => {
    expect(() => new CapabilityRegistry(["streaming", "streaming"])).toThrow(
      "Duplicate",
    );
  });
});
