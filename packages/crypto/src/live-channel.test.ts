import { describe, expect, it } from "vitest";

import {
  openLiveChannel,
  RelayHttpError,
  retryLiveFrame,
} from "./live-channel.js";

describe("live relay recovery", () => {
  it("retries temporary failures but immediately surfaces authorization errors", async () => {
    let attempts = 0;
    await expect(
      retryLiveFrame(
        async () => {
          if (++attempts === 1) throw new RelayHttpError(503);
          return "ready";
        },
        async () => undefined,
      ),
    ).resolves.toBe("ready");
    expect(attempts).toBe(2);
    attempts = 0;
    await expect(
      retryLiveFrame(
        async () => {
          attempts++;
          throw new RelayHttpError(403);
        },
        async () => undefined,
      ),
    ).rejects.toMatchObject({ status: 403 });
    expect(attempts).toBe(1);
  });

  it("reuses the ciphertext and event ID when an append response is lost", async () => {
    const frames: object[] = [];
    const channel = await openLiveChannel(
      {
        browser: crypto.randomUUID(),
        mac: crypto.randomUUID(),
        commands: crypto.randomUUID(),
        results: crypto.randomUUID(),
        key: "A".repeat(43),
      },
      "browser",
      async (frame) => {
        frames.push(frame);
        if (frames.length === 1) throw new TypeError("Lost response");
      },
    );
    await Promise.all([
      channel.send({ type: "run" }),
      channel.send({ type: "stop" }),
    ]);
    expect(frames).toHaveLength(3);
    expect(frames[0]).toBe(frames[1]);
    expect(frames[2]).toMatchObject({ sequence: 2 });
  });
});
