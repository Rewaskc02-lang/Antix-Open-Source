import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { AuthenticatedRoot } from "./authenticated-root.js";
import { ErrorBoundary } from "./error-boundary.js";
import { initializeWebMonitoring } from "./monitoring.js";
import "./styles.css";
import "./redesign.css";

const root = document.querySelector("#root");
if (!root) throw new Error("Application root is missing");
initializeWebMonitoring(import.meta.env);

createRoot(root).render(
  <StrictMode>
    <ErrorBoundary>
      <AuthenticatedRoot
        publishableKey={import.meta.env.VITE_CLERK_PUBLISHABLE_KEY}
        demoMode={import.meta.env.VITE_DEMO_MODE === "true"}
      />
    </ErrorBoundary>
  </StrictMode>,
);

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/service-worker.js");
  });
}
