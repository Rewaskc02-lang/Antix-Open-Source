interface RateLimitResult {
  readonly current: number;
  readonly ttl: number;
}

type RateLimitCallback = (
  error: Error | null,
  result?: RateLimitResult,
) => void;

export interface RateLimitStore {
  incr(
    key: string,
    callback: RateLimitCallback,
    timeWindow: number,
    max: number,
  ): void;
  child(): RateLimitStore;
}

export type RateLimitStoreConstructor = new (options: object) => RateLimitStore;

interface UpstashRateLimitOptions {
  readonly url: string;
  readonly token: string;
  readonly request?: typeof fetch;
}

const INCREMENT_SCRIPT = [
  "local current = redis.call('INCR', KEYS[1])",
  "if current == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end",
  "local ttl = redis.call('PTTL', KEYS[1])",
  "return {current, ttl}",
].join("\n");

export function createUpstashRateLimitStore(
  options: UpstashRateLimitOptions,
): RateLimitStoreConstructor {
  const url = options.url.replace(/\/+$/u, "");
  const request = options.request ?? fetch;

  return class UpstashRateLimitStore implements RateLimitStore {
    public constructor(pluginOptions: object) {
      void pluginOptions;
    }

    public incr(
      key: string,
      callback: RateLimitCallback,
      timeWindow: number,
      max: number,
    ): void {
      void max;
      void increment(key, timeWindow)
        .then((result) => callback(null, result))
        .catch((error: unknown) =>
          callback(
            error instanceof Error
              ? error
              : new Error("Upstash rate-limit request failed"),
          ),
        );
    }

    public child(): RateLimitStore {
      return this;
    }
  };

  async function increment(
    key: string,
    timeWindow: number,
  ): Promise<RateLimitResult> {
    const response = await request(url, {
      method: "POST",
      headers: {
        authorization: `Bearer ${options.token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify([
        "EVAL",
        INCREMENT_SCRIPT,
        "1",
        `antix:rate-limit:${key}`,
        String(timeWindow),
      ]),
      signal: AbortSignal.timeout(2_000),
    });
    if (!response.ok) {
      throw new Error(`Upstash rate-limit request failed (${response.status})`);
    }
    const payload = (await response.json()) as { result?: unknown };
    if (
      !Array.isArray(payload.result) ||
      payload.result.length !== 2 ||
      !payload.result.every(
        (value) => typeof value === "number" && Number.isFinite(value),
      ) ||
      payload.result[0] < 1 ||
      payload.result[1] < 0
    ) {
      throw new Error("Upstash returned an invalid counter response");
    }
    return { current: payload.result[0], ttl: payload.result[1] };
  }
}

export function rateLimitStoreFromEnvironment(
  environment: NodeJS.ProcessEnv,
): RateLimitStoreConstructor | undefined {
  const url = environment.UPSTASH_REDIS_REST_URL;
  const token = environment.UPSTASH_REDIS_REST_TOKEN;
  if (!url && !token) return undefined;
  if (!url) throw new Error("UPSTASH_REDIS_REST_URL is required");
  if (!token) throw new Error("UPSTASH_REDIS_REST_TOKEN is required");
  return createUpstashRateLimitStore({ url, token });
}
