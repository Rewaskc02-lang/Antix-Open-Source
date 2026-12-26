import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { AutomationPanel, ContinuityPanel } from "./continuity-panel.js";

describe("ContinuityPanel", () => {
  it("generates an editable handoff with remaining work and pending commands", async () => {
    const user = userEvent.setup();
    render(
      <ContinuityPanel
        initialObjective="Add interruption recovery"
        onBack={() => {}}
      />,
    );

    await user.type(
      screen.getByLabelText("Last known state"),
      "Core model is complete.",
    );
    await user.type(
      screen.getByLabelText("Completed work"),
      "Added core model\nAdded tests",
    );
    await user.type(
      screen.getByLabelText("Remaining work"),
      "Build the UI\nRun full checks",
    );
    await user.type(
      screen.getByLabelText("Commands not yet run"),
      "pnpm check",
    );
    await user.click(screen.getByRole("button", { name: "Generate handoff" }));

    const output = screen.getByLabelText("Generated handoff");
    expect((output as HTMLTextAreaElement).value).toContain("Build the UI");
    expect((output as HTMLTextAreaElement).value).toContain("`pnpm check`");
    expect(
      screen.getByText(/Review every line before sharing/),
    ).toBeInTheDocument();
  });

  it("copies the reviewed handoff", async () => {
    const user = userEvent.setup();
    const writeText = vi
      .spyOn(navigator.clipboard, "writeText")
      .mockResolvedValue(undefined);
    render(
      <ContinuityPanel
        initialObjective="Resume the project"
        onBack={() => {}}
      />,
    );
    await user.type(screen.getByLabelText("Last known state"), "Interrupted");
    await user.type(screen.getByLabelText("Remaining work"), "Continue safely");
    await user.click(screen.getByRole("button", { name: "Generate handoff" }));
    await user.click(screen.getByRole("button", { name: "Copy handoff" }));

    expect(writeText).toHaveBeenCalledOnce();
    expect(screen.getByText("Handoff copied")).toBeInTheDocument();
  });
});

describe("AutomationPanel", () => {
  it("generates a direct automation prompt with safety and verification", async () => {
    const user = userEvent.setup();
    render(<AutomationPanel onBack={() => {}} />);

    await user.type(
      screen.getByLabelText("Automation objective"),
      "Keep dependencies current",
    );
    await user.type(
      screen.getByLabelText("Trigger or schedule"),
      "Every Monday at 09:00 Asia/Kolkata",
    );
    await user.type(
      screen.getByLabelText("Workflow steps"),
      "Inspect outdated packages\nOpen a focused pull request",
    );
    await user.type(
      screen.getByLabelText("Verification checks"),
      "Run pnpm check",
    );
    await user.click(
      screen.getByRole("button", { name: "Generate automation prompt" }),
    );

    expect(
      (
        screen.getByLabelText(
          "Generated automation prompt",
        ) as HTMLTextAreaElement
      ).value,
    ).toContain("Completion contract");
  });

  it("clears the copied notice when the prompt is edited, then copies again", async () => {
    const user = userEvent.setup();
    const writeText = vi
      .spyOn(navigator.clipboard, "writeText")
      .mockResolvedValue(undefined);
    render(<AutomationPanel onBack={() => {}} />);

    await user.type(
      screen.getByLabelText("Automation objective"),
      "Keep dependencies current",
    );
    await user.type(
      screen.getByLabelText("Trigger or schedule"),
      "Every Monday at 09:00 Asia/Kolkata",
    );
    await user.type(
      screen.getByLabelText("Workflow steps"),
      "Inspect outdated packages",
    );
    await user.type(
      screen.getByLabelText("Verification checks"),
      "Run pnpm check",
    );
    await user.click(
      screen.getByRole("button", { name: "Generate automation prompt" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Copy automation prompt" }),
    );
    expect(screen.getByText("Automation prompt copied")).toBeInTheDocument();

    const output = screen.getByLabelText(
      "Generated automation prompt",
    ) as HTMLTextAreaElement;
    await user.type(output, " edited");
    expect(
      screen.queryByText("Automation prompt copied"),
    ).not.toBeInTheDocument();
    expect(output.value).toContain(" edited");

    await user.click(
      screen.getByRole("button", { name: "Copy automation prompt" }),
    );
    expect(writeText).toHaveBeenCalledTimes(2);
    expect(writeText).toHaveBeenLastCalledWith(output.value);
    expect(screen.getByText("Automation prompt copied")).toBeInTheDocument();
  });
});
