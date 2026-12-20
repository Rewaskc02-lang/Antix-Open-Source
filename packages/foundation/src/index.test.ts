import { describe, expect, it } from "vitest";

import { projectIdentity } from "./index.js";

describe("shared foundation", () => {
  it("publishes a stable project identity", () => {
    expect(projectIdentity).toEqual({
      name: "AgentBridge",
      protocolVersion: 1,
    });
  });
});
