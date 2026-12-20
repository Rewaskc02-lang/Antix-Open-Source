import { ClerkProvider, Show, SignIn } from "@clerk/react";

import { App } from "./app.js";
import { RelayBootstrap } from "./relay-bootstrap.js";
import { LiveWorker } from "./live-worker.js";
import { MacApproval } from "./mac-approval.js";
import { useState } from "react";

interface AuthenticatedRootProps {
  readonly publishableKey?: string | undefined;
  readonly demoMode?: boolean | undefined;
}

export function AuthenticatedRoot({
  publishableKey,
  demoMode = false,
}: AuthenticatedRootProps) {
  const [approval] = useState(() => {
    const fragment = window.location.hash.slice(1);
    return new URLSearchParams(fragment).get("macApproval") === "1"
      ? fragment
      : null;
  });
  if (demoMode) return <App />;
  if (!publishableKey) {
    return (
      <main className="onboarding shell compact">
        <section className="form-panel" aria-labelledby="setup-title">
          <p className="eyebrow">Private alpha</p>
          <h1 id="setup-title">Sign-in setup is incomplete.</h1>
          <p className="supporting">
            The owner needs to connect the managed authentication account before
            this deployment can accept testers.
          </p>
        </section>
      </main>
    );
  }

  return (
    <ClerkProvider publishableKey={publishableKey}>
      <Show when="signed-out">
        <main className="onboarding shell compact">
          <section className="form-panel" aria-label="Sign in to Antix">
            <SignIn routing="hash" />
          </section>
        </main>
      </Show>
      <Show when="signed-in">
        <RelayBootstrap>
          {approval ? <MacApproval fragment={approval} /> : <LiveWorker />}
        </RelayBootstrap>
      </Show>
    </ClerkProvider>
  );
}
