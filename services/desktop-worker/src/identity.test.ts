import {
  DeviceIdentityStore,
  MemorySecureKeyBackend,
} from "@agentbridge/crypto";
import { describe, expect, it } from "vitest";

import { WorkerIdentity } from "./identity.js";

describe("WorkerIdentity", () => {
  it("reuses an opaque device identity instead of generating a new one", async () => {
    const backend = new MemorySecureKeyBackend();
    const identity = new WorkerIdentity(new DeviceIdentityStore(backend));

    const first = await identity.initialize();
    const second = await identity.initialize();

    expect(second).toEqual(first);
    expect(
      backend.privateKeysAreNonExtractable("agentbridge-macos-worker"),
    ).toBe(true);
  });
});
