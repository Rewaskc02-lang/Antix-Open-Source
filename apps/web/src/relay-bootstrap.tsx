import {
  IndexedDbSecureKeyBackend,
  type DevicePublicKeys,
} from "@agentbridge/crypto";
import { useAuth } from "@clerk/react";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";

interface RelaySession {
  readonly deviceId: string;
  readonly accessToken: string;
  readonly expiresAt: string;
  readonly credential?: (rejectedToken?: string) => Promise<string>;
}

export const RelaySessionContext = createContext<RelaySession | null>(null);
const KEY_ID = "antix-browser-device-v1";

export function useRelaySession(): RelaySession {
  const session = useContext(RelaySessionContext);
  if (!session) throw new Error("Relay session is not ready");
  return session;
}

export function RelayBootstrap({ children }: { readonly children: ReactNode }) {
  const { getToken } = useAuth();
  const [session, setSession] = useState<RelaySession | null>(null);
  const [failure, setFailure] = useState(false);
  const current = useRef<RelaySession | null>(null);
  const refreshing = useRef<Promise<RelaySession> | null>(null);

  async function credential(rejectedToken?: string) {
    const existing = current.current;
    if (
      existing &&
      existing.accessToken !== rejectedToken &&
      Date.parse(existing.expiresAt) > Date.now() + 20_000
    )
      return existing.accessToken;
    const refresh = (refreshing.current ??= provisionBrowserRelay(() =>
      getToken({ skipCache: true }),
    )
      .then((replacement) => {
        if (existing && replacement.deviceId !== existing.deviceId)
          throw new Error("Browser identity changed");
        current.current = replacement;
        return replacement;
      })
      .finally(() => {
        refreshing.current = null;
      }));
    return (await refresh).accessToken;
  }

  useEffect(() => {
    const controller = new AbortController();
    setFailure(false);
    void provisionBrowserRelay(getToken, controller.signal)
      .then((provisioned) => {
        if (controller.signal.aborted) return;
        current.current = provisioned;
        setSession(provisioned);
      })
      .catch((error: unknown) => {
        if (!(error instanceof DOMException && error.name === "AbortError")) {
          setFailure(true);
        }
      });
    return () => controller.abort();
  }, [getToken]);

  if (failure) {
    return (
      <main className="onboarding shell compact">
        <section className="form-panel" aria-labelledby="device-error-title">
          <p className="eyebrow">Secure device setup</p>
          <h1 id="device-error-title">This browser could not be secured.</h1>
          <p className="supporting">
            Use an up-to-date browser over HTTPS, then reload. No relay command
            was sent.
          </p>
        </section>
      </main>
    );
  }
  if (!session) {
    return (
      <main className="onboarding shell compact">
        <section className="form-panel" aria-live="polite">
          <p className="eyebrow">Secure device setup</p>
          <h1>Preparing encrypted access…</h1>
        </section>
      </main>
    );
  }
  return (
    <RelaySessionContext.Provider value={{ ...session, credential }}>
      {children}
    </RelaySessionContext.Provider>
  );
}

export async function provisionBrowserRelay(
  getToken: () => Promise<string | null>,
  signal?: AbortSignal,
): Promise<RelaySession> {
  const backend = new IndexedDbSecureKeyBackend();
  const publicKeys =
    (await backend.publicKeys(KEY_ID)) ?? (await backend.create(KEY_ID));
  const deviceId = await deviceUuidForPublicKeys(publicKeys);
  const sessionToken = await getToken();
  if (!sessionToken) throw new Error("Managed session token is unavailable");
  const response = await fetch("/v1/bootstrap/devices", {
    method: "POST",
    headers: {
      authorization: `Bearer ${sessionToken}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      deviceId,
      label: browserLabel(),
      publicKey: JSON.stringify(publicKeys),
    }),
    ...(signal ? { signal } : {}),
  });
  if (!response.ok) throw new Error("Relay device bootstrap failed");
  return parseRelaySession(await response.json(), deviceId);
}

export async function deviceUuidForPublicKeys(
  publicKeys: DevicePublicKeys,
): Promise<string> {
  const canonical = stableJson(publicKeys);
  const bytes = new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical)),
  ).slice(0, 16);
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = [...bytes]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function browserLabel(): string {
  const platform = navigator.platform;
  return platform ? `Browser on ${platform}`.slice(0, 120) : "Browser device";
}

export function parseRelaySession(
  value: unknown,
  expectedDeviceId: string,
): RelaySession {
  if (!value || typeof value !== "object")
    throw new Error("Invalid relay response");
  const response = value as Partial<Record<keyof RelaySession, unknown>>;
  if (
    response.deviceId !== expectedDeviceId ||
    typeof response.accessToken !== "string" ||
    !/^[A-Za-z0-9_-]{64}$/u.test(response.accessToken) ||
    typeof response.expiresAt !== "string" ||
    !Number.isFinite(Date.parse(response.expiresAt))
  ) {
    throw new Error("Invalid relay response");
  }
  return {
    deviceId: expectedDeviceId,
    accessToken: response.accessToken,
    expiresAt: response.expiresAt,
  };
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value)
      .filter(([, item]) => item !== undefined)
      .toSorted(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}
