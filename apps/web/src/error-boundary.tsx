import { Component, type ErrorInfo, type ReactNode } from "react";

import { captureWebException } from "./monitoring.js";

interface ErrorBoundaryProps {
  readonly children: ReactNode;
}

interface ErrorBoundaryState {
  readonly failed: boolean;
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  public override state: ErrorBoundaryState = { failed: false };

  public static getDerivedStateFromError(): ErrorBoundaryState {
    return { failed: true };
  }

  public override componentDidCatch(error: Error, info: ErrorInfo): void {
    void info;
    captureWebException(error);
  }

  public override render(): ReactNode {
    if (this.state.failed) {
      return (
        <main className="onboarding shell compact">
          <section className="form-panel" aria-labelledby="error-title">
            <p className="eyebrow">Connection interrupted</p>
            <h1 id="error-title">Antix needs a fresh start.</h1>
            <p className="supporting">
              No command was sent. Reload the page to reconnect safely.
            </p>
            <button
              className="button primary"
              type="button"
              onClick={() => window.location.reload()}
            >
              Reload Antix
            </button>
          </section>
        </main>
      );
    }
    return this.props.children;
  }
}
