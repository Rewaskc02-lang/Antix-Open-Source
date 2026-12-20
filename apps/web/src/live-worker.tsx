import {
  openLiveChannel,
  RelayHttpError,
  type LivePair,
} from "@agentbridge/crypto";
import { useEffect, useState } from "react";
import { useRelaySession } from "./relay-bootstrap.js";
import { AutomationPanel, ContinuityPanel } from "./continuity-panel.js";
import { WorkerAvatar } from "./worker-avatar.js";
import "./worker-workspace.css";

export function LiveWorker() {
  const session = useRelaySession();
  const [code, setCode] = useState("");
  const [channel, setChannel] =
    useState<Awaited<ReturnType<typeof openLiveChannel>>>();
  const [prompt, setPrompt] = useState("");
  const [enabled, setEnabled] = useState(true);
  const [status, setStatus] = useState("");
  const [handoff, setHandoff] = useState("");
  const [busy, setBusy] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [tool, setTool] = useState("");
  useEffect(() => {
    if (!channel) return;
    const connection = channel;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        for (const message of await connection.receive()) {
          if (stopped) return;
          const result = message as {
            status: string;
            text?: string;
            handoff?: string;
          };
          setStatus([result.status, result.text].filter(Boolean).join("\n"));
          setHandoff(result.handoff ?? "");
          setBusy(false);
        }
        if (!stopped) setReconnecting(false);
        if (!stopped) timer = setTimeout(() => void poll(), 2500);
      } catch {
        if (!stopped) {
          setReconnecting(true);
          timer = setTimeout(() => void poll(), 5000);
        }
      }
    }
    void poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [channel]);
  async function pair() {
    try {
      const data = JSON.parse(code) as LivePair;
      if (data.browser !== session.deviceId) throw new Error();
      const connected = await openLiveChannel(
        data,
        "browser",
        async (frame) => {
          const post = (token: string) =>
            fetch("/v1/frames", {
              method: "POST",
              signal: AbortSignal.timeout(10_000),
              headers: {
                authorization: "Bearer " + token,
                "content-type": "application/json",
              },
              body: JSON.stringify(frame),
            });
          const token = (await session.credential?.()) ?? session.accessToken;
          let response = await post(token);
          if (response.status === 401 && session.credential)
            response = await post(await session.credential(token));
          if (!response.ok) throw new RelayHttpError(response.status);
          return response.json();
        },
      );
      setCode("");
      setChannel(connected);
      setStatus("Waiting for Mac results.");
    } catch {
      setStatus("Check the pairing code and browser device ID.");
    }
  }
  async function run(text: string) {
    if (!channel || !text.trim() || busy) return;
    setBusy(true);
    try {
      await channel.send({ type: "run", prompt: text, continuity: enabled });
      setStatus("Command sent.");
    } catch {
      setBusy(false);
      setStatus("Command delivery could not be confirmed.");
    }
  }
  if (tool === "automation")
    return <AutomationPanel onBack={() => setTool("")} />;
  if (tool === "handoff") return <ContinuityPanel onBack={() => setTool("")} />;
  return (
    <main className="worker-workspace">
      <header className="worker-header">
        <span className="worker-brand">▲ ANTIX</span>
        <span
          className="worker-connection"
          data-paired={Boolean(channel) && !reconnecting}
        >
          {reconnecting
            ? "Reconnecting"
            : channel
              ? "Mac paired"
              : "Awaiting pairing"}
        </span>
      </header>
      <div className="worker-grid">
        <section className="worker-console">
          <p className="worker-kicker">LOCAL AGENT WORKSPACE</p>
          <h1>Mac worker</h1>
          {!channel ? (
            <>
              <p className="worker-description">
                Connect your Mac to run tasks and recover interrupted sessions.
              </p>
              <p className="worker-device">
                Pair the Mac with this browser device ID:{" "}
                <code>{session.deviceId}</code>
              </p>
              <label>
                Private pairing code
                <input
                  type="password"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
              </label>
              <button className="worker-primary" onClick={() => void pair()}>
                Connect to Mac
              </button>
            </>
          ) : (
            <>
              <label>
                Task
                <textarea
                  placeholder="Describe the task you want Codex to work on…"
                  maxLength={20000}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                />
              </label>
              <label className="worker-toggle">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                />{" "}
                Save an interruption handoff
              </label>
              <div className="worker-actions">
                <button
                  className="worker-primary"
                  disabled={busy || !prompt.trim()}
                  onClick={() => void run(prompt)}
                >
                  Run on Mac
                </button>
                <button
                  disabled={!busy}
                  onClick={() =>
                    void channel
                      .send({ type: "stop" })
                      .catch(() => setStatus("Stop delivery failed."))
                  }
                >
                  Stop agent
                </button>
              </div>
            </>
          )}
          <pre className="worker-output" role="status">
            {reconnecting ? "Reconnecting to the relay…" : status}
          </pre>
          <nav className="worker-tools" aria-label="Workspace tools">
            <button onClick={() => setTool("automation")}>
              Build automation prompt
            </button>
            <button onClick={() => setTool("handoff")}>
              Create agent handoff
            </button>
          </nav>
          {handoff && (
            <>
              <label>
                Saved handoff
                <textarea
                  value={handoff}
                  onChange={(e) => setHandoff(e.target.value)}
                />
              </label>
              <button disabled={busy} onClick={() => void run(handoff)}>
                Continue in a fresh Codex session
              </button>
            </>
          )}
        </section>
        <WorkerAvatar />
      </div>
    </main>
  );
}
