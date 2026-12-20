import { useState } from "react";
import { useAuth } from "@clerk/react";
import { parseRelaySession, useRelaySession } from "./relay-bootstrap.js";

export function MacApproval({ fragment }: { readonly fragment: string }) {
  const { getToken } = useAuth();
  const browser = useRelaySession();
  const [confirmation, setConfirmation] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const params = new URLSearchParams(fragment);
  const callback = params.get("callback") ?? "";
  const state = params.get("state") ?? "";
  const deviceId = params.get("deviceId") ?? "";
  const publicKey = params.get("publicKey") ?? "";
  const expectedBrowser = params.get("expectedBrowser");
  const browserMatches =
    !expectedBrowser || expectedBrowser === browser.deviceId;
  const valid =
    /^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/u.test(callback) &&
    Number(callback.split(":").at(-1)) <= 65535 &&
    /^[a-f0-9]{64}$/u.test(state) &&
    /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(deviceId) &&
    publicKey.length >= 32 &&
    publicKey.length <= 8192;
  async function approve() {
    if (
      !valid ||
      !browserMatches ||
      busy ||
      confirmation.trim().toLowerCase() !== state.slice(0, 8)
    )
      return;
    setBusy(true);
    try {
      const token = await getToken({ skipCache: true });
      if (!token) throw new Error();
      const response = await fetch("/v1/bootstrap/devices", {
        method: "POST",
        headers: {
          authorization: "Bearer " + token,
          "content-type": "application/json",
        },
        body: JSON.stringify({ deviceId, publicKey, label: "Mac worker" }),
      });
      if (!response.ok) throw new Error();
      const mac = parseRelaySession(await response.json(), deviceId);
      const result = new URLSearchParams({
        state,
        browser: browser.deviceId,
        accessToken: mac.accessToken,
      });
      window.location.replace(callback + "/#" + result.toString());
    } catch {
      setStatus(
        "Could not authorize the Mac. Check your sign-in and try again.",
      );
      setBusy(false);
    }
  }
  return (
    <main className="onboarding shell compact">
      <section className="form-panel">
        <h1>Authorize this Mac</h1>
        {!browserMatches ? (
          <p>Open this renewal link in the original paired browser.</p>
        ) : valid ? (
          <>
            <p>
              Enter the confirmation code printed in your own Mac’s Terminal.
            </p>
            <label>
              Confirmation code
              <input
                value={confirmation}
                maxLength={8}
                onChange={(event) => setConfirmation(event.target.value)}
                autoComplete="off"
              />
            </label>
            <button
              disabled={
                busy || confirmation.trim().toLowerCase() !== state.slice(0, 8)
              }
              onClick={() => void approve()}
            >
              Authorize Mac
            </button>
            <p role="status">{status}</p>
          </>
        ) : (
          <p>
            This approval link is invalid. Restart the Mac worker to get a new
            link.
          </p>
        )}
      </section>
    </main>
  );
}
