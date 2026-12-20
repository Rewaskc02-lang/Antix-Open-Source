import { FormEvent, useEffect, useState } from "react";

import { QrScanner } from "./qr-scanner.js";
import { AutomationPanel, ContinuityPanel } from "./continuity-panel.js";

type OnboardingStep =
  "welcome" | "login" | "pair" | "verify" | "devices" | "dashboard";

function Mark() {
  return (
    <span className="mark" aria-hidden="true">
      A
    </span>
  );
}

export function App({ authenticated = false }: { authenticated?: boolean }) {
  const [step, setStep] = useState<OnboardingStep>("welcome");
  const [manualPairing, setManualPairing] = useState(false);
  const [pairingCode, setPairingCode] = useState("");
  const [desktopTrusted, setDesktopTrusted] = useState(true);
  const [deviceNotice, setDeviceNotice] = useState("");

  if (step === "dashboard") return <Dashboard />;

  if (step === "welcome") {
    return (
      <main className="onboarding shell">
        <header className="brand">
          <Mark />
          <span>Antix</span>
        </header>
        <section className="welcome" aria-labelledby="welcome-title">
          <p className="eyebrow">Secure remote control for coding agents</p>
          <h1 id="welcome-title">Your agents, within reach.</h1>
          <p className="lede">
            Start work on your Mac, keep an eye on it from your phone, and stay
            in control of every risky action.
          </p>
          <ul className="trust-list" aria-label="Security promises">
            <li>
              <span aria-hidden="true">01</span>Your code stays on your machine
            </li>
            <li>
              <span aria-hidden="true">02</span>Messages are encrypted end to
              end
            </li>
            <li>
              <span aria-hidden="true">03</span>Risky actions always ask first
            </li>
          </ul>
          <button
            className="button primary"
            onClick={() => setStep(authenticated ? "pair" : "login")}
          >
            Get started <span aria-hidden="true">→</span>
          </button>
        </section>
        <p className="privacy-note">
          Open source · Self-hostable · Built for developers
        </p>
      </main>
    );
  }

  if (step === "login") {
    const submit = (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      setStep("pair");
    };
    return (
      <main className="onboarding shell compact">
        <header className="brand">
          <Mark />
          <span>Antix</span>
        </header>
        <section className="form-panel" aria-labelledby="login-title">
          <button
            className="back"
            onClick={() => setStep("welcome")}
            aria-label="Back"
          >
            ←
          </button>
          <p className="eyebrow">Step 1 of 2</p>
          <h1 id="login-title">Welcome back.</h1>
          <p className="supporting">
            Use your email to access your encrypted workspace.
          </p>
          <form onSubmit={submit}>
            <label htmlFor="email">Email address</label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
            />
            <button className="button primary" type="submit">
              Continue securely
            </button>
          </form>
          <p className="fine-print">
            No passwords in this demo. Production authentication will use a
            secure passkey or email link.
          </p>
        </section>
      </main>
    );
  }

  if (step === "pair")
    return (
      <main className="onboarding shell compact">
        <header className="brand">
          <Mark />
          <span>Antix</span>
        </header>
        <section className="form-panel" aria-labelledby="pair-title">
          <button
            className="back"
            onClick={() => setStep("login")}
            aria-label="Back"
          >
            ←
          </button>
          <p className="eyebrow">Step 2 of 2</p>
          <h1 id="pair-title">Pair your first device</h1>
          <p className="supporting">
            Open Antix on your Mac and scan its one-time pairing code.
          </p>
          <QrScanner
            onScan={() => {
              setPairingCode("483921");
              setStep("verify");
            }}
          />
          {!manualPairing ? (
            <button
              className="button secondary"
              onClick={() => setManualPairing(true)}
            >
              Use pairing code
            </button>
          ) : (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                setStep("verify");
              }}
            >
              <label htmlFor="pairing-code">One-time pairing code</label>
              <input
                id="pairing-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                value={pairingCode}
                onChange={(event) =>
                  setPairingCode(event.target.value.replace(/\D/g, ""))
                }
                required
              />
              <button className="button primary" type="submit">
                Verify device
              </button>
            </form>
          )}
          <p className="secure-line">
            <span aria-hidden="true">◇</span> Encrypted end to end
          </p>
        </section>
      </main>
    );

  if (step === "verify") {
    const displayCode = `${pairingCode.slice(0, 3)} ${pairingCode.slice(3)}`;
    return (
      <main className="onboarding shell compact">
        <header className="brand">
          <Mark />
          <span>Antix</span>
        </header>
        <section
          className="form-panel verify-panel"
          aria-labelledby="verify-title"
        >
          <p className="eyebrow">Identity check</p>
          <h1 id="verify-title">Do these codes match?</h1>
          <p className="supporting">
            Confirm the same code is visible on your Mac before trusting this
            connection.
          </p>
          <output className="verification-code" aria-label="Verification code">
            {displayCode}
          </output>
          <button className="button primary" onClick={() => setStep("devices")}>
            Codes match
          </button>
          <button
            className="button text-button"
            onClick={() => setStep("pair")}
          >
            They do not match
          </button>
        </section>
      </main>
    );
  }

  return (
    <main className="app-shell">
      <header className="app-header">
        <div className="brand">
          <Mark />
          <span>Antix</span>
        </div>
        <span className="status online">Connected</span>
      </header>
      <section className="page" aria-labelledby="devices-title">
        {deviceNotice && (
          <p className="notice danger-notice" role="status">
            {deviceNotice}
          </p>
        )}
        <p className="eyebrow">Security</p>
        <h1 id="devices-title">Devices</h1>
        <p className="supporting">
          Only devices you trust can access your encrypted sessions.
        </p>
        <ul className="device-list">
          {desktopTrusted && (
            <li>
              <span className="device-icon" aria-hidden="true">
                ⌘
              </span>
              <span>
                <strong>Developer MacBook</strong>
                <small>Online · paired just now</small>
              </span>
              <span className="status online">Online</span>
              <button
                className="device-action"
                aria-label="Revoke Developer MacBook"
                onClick={() => {
                  setDesktopTrusted(false);
                  setDeviceNotice("Device revoked");
                }}
              >
                Revoke
              </button>
            </li>
          )}
          <li>
            <span className="device-icon" aria-hidden="true">
              ▯
            </span>
            <span>
              <strong>This phone</strong>
              <small>Current device</small>
            </span>
            <span className="status trusted">Trusted</span>
          </li>
        </ul>
        <button className="button primary" onClick={() => setStep("dashboard")}>
          Continue to dashboard
        </button>
      </section>
    </main>
  );
}

type DashboardView = "home" | "new" | "session" | "handoff" | "automation";
type SessionTab = "chat" | "changes" | "terminal";
type SessionStatus = "running" | "cancelled" | "stopped";

const sessionStatusLabels: Record<SessionStatus, string> = {
  running: "Running",
  cancelled: "Cancelled",
  stopped: "Stopped",
};

export function Dashboard() {
  const [view, setView] = useState<DashboardView>("home");
  const [tab, setTab] = useState<SessionTab>("chat");
  const [prompt, setPrompt] = useState("");
  const [decision, setDecision] = useState<"pending" | "allowed" | "denied">(
    "pending",
  );
  const [notice, setNotice] = useState("");
  const [online, setOnline] = useState(navigator.onLine);
  const [sessionStatus, setSessionStatus] = useState<SessionStatus>("running");
  const [autoHandoff, setAutoHandoff] = useState(true);

  useEffect(() => {
    const connected = () => setOnline(true);
    const disconnected = () => setOnline(false);
    window.addEventListener("online", connected);
    window.addEventListener("offline", disconnected);
    return () => {
      window.removeEventListener("online", connected);
      window.removeEventListener("offline", disconnected);
    };
  }, []);

  const startSession = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setDecision("pending");
    setSessionStatus("running");
    setNotice("");
    setView("session");
  };

  const stopEverything = () => {
    setSessionStatus("stopped");
    setNotice("All agents stopped");
  };

  if (view === "handoff") {
    return (
      <main className="app-shell dashboard-shell">
        <AppHeader online={online} />
        <ContinuityPanel
          initialObjective={prompt}
          onBack={() =>
            setView(sessionStatus === "running" ? "home" : "session")
          }
        />
      </main>
    );
  }

  if (view === "automation") {
    return (
      <main className="app-shell dashboard-shell">
        <AppHeader online={online} />
        <AutomationPanel onBack={() => setView("home")} />
      </main>
    );
  }

  return (
    <main className="app-shell dashboard-shell">
      <AppHeader online={online} />
      {notice && (
        <p
          className={`notice ${
            notice === "Session cancelled" || notice === "All agents stopped"
              ? "danger-notice"
              : ""
          }`}
          role="status"
        >
          {notice}
        </p>
      )}
      {view === "home" && (
        <section className="page dashboard" aria-labelledby="dashboard-title">
          <p className="eyebrow">Developer MacBook · Online</p>
          <h1 id="dashboard-title">Your agent is ready.</h1>
          <p className="supporting">
            Start a focused task, then review every important action from here.
          </p>
          <button className="button primary" onClick={() => setView("new")}>
            New session
          </button>
          <div className="continuity-tools" aria-label="Continuity tools">
            <button className="tool-link" onClick={() => setView("handoff")}>
              <strong>Create agent handoff</strong>
              <span>
                Move interrupted work to another agent without losing the plan.
              </span>
            </button>
            <button className="tool-link" onClick={() => setView("automation")}>
              <strong>Build automation prompt</strong>
              <span>
                Turn a project workflow into a guarded, ready-to-use prompt.
              </span>
            </button>
          </div>
          <section className="session-summary" aria-labelledby="recent-title">
            <div>
              <p className="section-label">Workspace</p>
              <h2 id="recent-title">Developer MacBook</h2>
              <p>Antix · Codex available</p>
            </div>
            <dl className="workspace-facts">
              <div>
                <dt>Connection</dt>
                <dd>Encrypted</dd>
              </div>
              <div>
                <dt>Pending</dt>
                <dd>0 approvals</dd>
              </div>
              <div>
                <dt>Last active</dt>
                <dd>Just now</dd>
              </div>
            </dl>
          </section>
          <button className="button danger" onClick={stopEverything}>
            Emergency stop
          </button>
        </section>
      )}
      {view === "new" && (
        <section className="page" aria-labelledby="new-session-title">
          <button
            className="back"
            onClick={() => setView("home")}
            aria-label="Back"
          >
            ←
          </button>
          <p className="eyebrow">New session</p>
          <h1 id="new-session-title">What are we building?</h1>
          <form onSubmit={startSession}>
            <label htmlFor="workspace">Workspace</label>
            <select id="workspace" defaultValue="antix">
              <option value="antix">Antix · ~/Desktop/Antix</option>
            </select>
            <label htmlFor="agent">Agent</label>
            <select id="agent" defaultValue="fake">
              <option value="fake">Fake Agent · test mode</option>
            </select>
            <label htmlFor="prompt">What should the agent do?</label>
            <textarea
              id="prompt"
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              required
              rows={6}
            />
            <p className="capability-note">
              Streaming, approvals, diffs, terminal, and cancellation supported.
              Resume is unavailable for this adapter.
            </p>
            <label className="toggle-row" htmlFor="auto-handoff">
              <input
                id="auto-handoff"
                type="checkbox"
                checked={autoHandoff}
                onChange={(event) => setAutoHandoff(event.target.checked)}
              />
              <span>
                <strong>Create a handoff if this agent stops</strong>
                <small>
                  Saves sanitized progress, remaining work, and unrun commands
                  locally.
                </small>
              </span>
            </label>
            <button className="button primary" type="submit">
              Start session
            </button>
          </form>
        </section>
      )}
      {view === "session" && (
        <section className="session-page" aria-labelledby="session-title">
          <div className="session-heading">
            <div>
              <p className={`eyebrow session-state ${sessionStatus}`}>
                {sessionStatusLabels[sessionStatus]} · Fake Agent
              </p>
              <h1 id="session-title">Health check</h1>
            </div>
            {sessionStatus === "running" && (
              <button
                className="button danger compact-button"
                onClick={() => {
                  setSessionStatus("cancelled");
                  setNotice("Session cancelled");
                }}
              >
                Cancel session
              </button>
            )}
          </div>
          <div className="tabs" role="tablist" aria-label="Session details">
            {(["chat", "changes", "terminal"] as const).map((name) => (
              <button
                key={name}
                role="tab"
                aria-selected={tab === name}
                onClick={() => setTab(name)}
              >
                {name[0]?.toUpperCase()}
                {name.slice(1)}
              </button>
            ))}
          </div>
          {tab === "chat" && (
            <div className="stream" role="tabpanel">
              <article className="message user-message">
                <small>You</small>
                <p>{prompt}</p>
              </article>
              {decision === "pending" ? (
                <article
                  className="approval-card"
                  aria-labelledby="approval-title"
                >
                  <p className="eyebrow">Permission request</p>
                  <h2 id="approval-title">Approval needed</h2>
                  <p>
                    The agent wants to update one file inside the Antix
                    workspace. This is a local, reversible change.
                  </p>
                  <code>src/health.ts · modify</code>
                  <div className="action-row">
                    <button
                      className="button primary"
                      onClick={() => setDecision("allowed")}
                    >
                      Allow once
                    </button>
                    <button
                      className="button secondary"
                      onClick={() => setDecision("denied")}
                    >
                      Deny
                    </button>
                  </div>
                </article>
              ) : decision === "allowed" ? (
                <article className="message agent-message" aria-live="polite">
                  <small>Fake Agent</small>
                  <p>Added a health check and its tests.</p>
                </article>
              ) : (
                <article className="message denied-message" aria-live="polite">
                  <small>Permission center</small>
                  <p>Request denied</p>
                </article>
              )}
            </div>
          )}
          {tab === "changes" && (
            <pre className="code-view" role="tabpanel">
              <code>
                + return {"{"} status: 'ok' {"}"}
              </code>
            </pre>
          )}
          {tab === "terminal" && (
            <pre className="code-view terminal" role="tabpanel">
              <code>$ pnpm test{"\n"}Tests 4 passed</code>
            </pre>
          )}
          {sessionStatus !== "stopped" && (
            <button
              className="button danger emergency"
              onClick={stopEverything}
            >
              Emergency stop
            </button>
          )}
          {sessionStatus !== "running" && (
            <button
              className="button secondary emergency"
              onClick={() => setView("handoff")}
            >
              Review continuation handoff
            </button>
          )}
        </section>
      )}
    </main>
  );
}

function AppHeader({ online }: { readonly online: boolean }) {
  return (
    <header className="app-header">
      <div className="brand">
        <Mark />
        <span>Antix</span>
        <small>Remote workspace</small>
      </div>
      <span className={`status ${online ? "online" : "offline"}`}>
        {online ? "Live" : "Reconnecting"}
      </span>
    </header>
  );
}
