import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { App, Dashboard } from "./app.js";

describe("Antix onboarding", () => {
  it("signs in and reaches secure device pairing", async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(
      screen.getByRole("heading", { name: "Your agents, within reach." }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Get started" }));
    await user.type(screen.getByLabelText("Email address"), "dev@example.com");
    await user.click(screen.getByRole("button", { name: "Continue securely" }));

    expect(
      screen.getByRole("heading", { name: "Pair your first device" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Encrypted end to end")).toBeInTheDocument();
  });

  it("verifies a one-time pairing code and opens device management", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: "Get started" }));
    await user.type(screen.getByLabelText("Email address"), "dev@example.com");
    await user.click(screen.getByRole("button", { name: "Continue securely" }));
    await user.click(screen.getByRole("button", { name: "Use pairing code" }));
    await user.type(screen.getByLabelText("One-time pairing code"), "483921");
    await user.click(screen.getByRole("button", { name: "Verify device" }));

    expect(screen.getByText("483 921")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Codes match" }));

    expect(
      screen.getByRole("heading", { name: "Devices" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Developer MacBook")).toBeInTheDocument();
    expect(screen.getByText("This phone")).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "Revoke Developer MacBook" }),
    );
    expect(screen.getByText("Device revoked")).toBeInTheDocument();
  });

  it("creates and controls a capability-aware fake-agent session", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Get started" }));
    await user.type(screen.getByLabelText("Email address"), "dev@example.com");
    await user.click(screen.getByRole("button", { name: "Continue securely" }));
    await user.click(screen.getByRole("button", { name: "Use pairing code" }));
    await user.type(screen.getByLabelText("One-time pairing code"), "483921");
    await user.click(screen.getByRole("button", { name: "Verify device" }));
    await user.click(screen.getByRole("button", { name: "Codes match" }));
    await user.click(
      screen.getByRole("button", { name: "Continue to dashboard" }),
    );

    expect(
      screen.getByRole("heading", { name: "Your agent is ready." }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "New session" }));
    await user.type(
      screen.getByLabelText("What should the agent do?"),
      "Add a health check",
    );
    await user.click(screen.getByRole("button", { name: "Start session" }));

    expect(await screen.findByText("Approval needed")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Allow once" }));
    expect(
      screen.getByText("Added a health check and its tests."),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "Changes" }));
    expect(screen.getByText("+ return { status: 'ok' }")).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Terminal" }));
    expect(screen.getByText(/Tests 4 passed/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Cancel session" }));
    expect(screen.getByText("Session cancelled")).toBeInTheDocument();
    expect(screen.getByText("Cancelled · Fake Agent")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Cancel session" }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Emergency stop" }));
    expect(screen.getByText("All agents stopped")).toBeInTheDocument();
    expect(screen.getByText("Stopped · Fake Agent")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Emergency stop" }),
    ).not.toBeInTheDocument();
  });

  it("denies an approval without exposing unsupported resume controls", async () => {
    const user = userEvent.setup();
    render(<Dashboard />);
    await user.click(screen.getByRole("button", { name: "New session" }));
    expect(screen.getByText(/Resume is unavailable/)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Resume" }),
    ).not.toBeInTheDocument();
    await user.type(
      screen.getByLabelText("What should the agent do?"),
      "Inspect the project",
    );
    await user.click(screen.getByRole("button", { name: "Start session" }));
    await user.click(screen.getByRole("button", { name: "Deny" }));
    expect(screen.getByText("Request denied")).toBeInTheDocument();
  });
});
