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

  it("leaves an untouched draft without a confirmation warning", async () => {
    const user = userEvent.setup();
    const onBack = vi.fn();
    render(<ContinuityPanel onBack={onBack} />);

    await user.click(screen.getByRole("button", { name: "Back" }));

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(onBack).toHaveBeenCalledOnce();
  });

  it("leaves a prefilled draft without warning when unedited, and warns when edited", async () => {
    const user = userEvent.setup();
    const onBack = vi.fn();
    const { unmount } = render(
      <ContinuityPanel
        initialObjective="Synthetic prefilled objective"
        onBack={onBack}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(onBack).toHaveBeenCalledOnce();

    unmount();
    onBack.mockClear();
    render(
      <ContinuityPanel
        initialObjective="Synthetic prefilled objective"
        onBack={onBack}
      />,
    );

    await user.type(screen.getByLabelText("Original objective"), " with edits");
    await user.click(screen.getByRole("button", { name: "Back" }));

    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    expect(onBack).not.toHaveBeenCalled();
  });

  it("warns when leaving after editing form inputs or reviewed Markdown", async () => {
    const user = userEvent.setup();
    const onBack = vi.fn();
    render(
      <ContinuityPanel
        initialObjective="Synthetic objective"
        onBack={onBack}
      />,
    );

    await user.type(
      screen.getByLabelText("Last known state"),
      "Synthetic state",
    );
    await user.type(screen.getByLabelText("Remaining work"), "Synthetic task");
    await user.click(screen.getByRole("button", { name: "Generate handoff" }));

    const output = screen.getByLabelText(
      "Generated handoff",
    ) as HTMLTextAreaElement;
    await user.type(output, "\nSynthetic review note");

    await user.click(screen.getByRole("button", { name: "Back" }));

    expect(
      screen.getByRole("alertdialog", { name: "Discard unsaved handoff?" }),
    ).toBeInTheDocument();
    expect(onBack).not.toHaveBeenCalled();
  });

  it("preserves the draft and restores focus to Back when choosing Stay", async () => {
    const user = userEvent.setup();
    const onBack = vi.fn();
    render(<ContinuityPanel onBack={onBack} />);

    const stateInput = screen.getByLabelText(
      "Last known state",
    ) as HTMLTextAreaElement;
    await user.type(stateInput, "Unsaved synthetic state");

    const backButton = screen.getByRole("button", { name: "Back" });
    await user.click(backButton);

    const stayButton = screen.getByRole("button", { name: "Stay" });
    expect(stayButton).toHaveFocus();

    await user.click(stayButton);

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(onBack).not.toHaveBeenCalled();
    expect(stateInput.value).toBe("Unsaved synthetic state");
    expect(backButton).toHaveFocus();
  });

  it("clears draft state and invokes onBack once when choosing Discard", async () => {
    const user = userEvent.setup();
    const onBack = vi.fn();
    vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
    render(
      <ContinuityPanel
        initialObjective="Synthetic objective"
        onBack={onBack}
      />,
    );

    const stateInput = screen.getByLabelText(
      "Last known state",
    ) as HTMLTextAreaElement;
    const remainingInput = screen.getByLabelText(
      "Remaining work",
    ) as HTMLTextAreaElement;
    await user.type(stateInput, "Synthetic state");
    await user.type(remainingInput, "Synthetic remaining");
    await user.click(screen.getByRole("button", { name: "Generate handoff" }));
    await user.click(screen.getByRole("button", { name: "Copy handoff" }));
    expect(screen.getByText("Handoff copied")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Back" }));
    await user.click(screen.getByRole("button", { name: "Discard" }));

    expect(onBack).toHaveBeenCalledOnce();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(
      (screen.getByLabelText("Original objective") as HTMLTextAreaElement)
        .value,
    ).toBe("");
    expect(stateInput.value).toBe("");
    expect(remainingInput.value).toBe("");
    expect(
      screen.queryByLabelText("Generated handoff"),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Handoff copied")).not.toBeInTheDocument();
  });

  it("does not warn after edits are reverted back to initial values", async () => {
    const user = userEvent.setup();
    const onBack = vi.fn();
    render(
      <ContinuityPanel
        initialObjective="Synthetic objective"
        onBack={onBack}
      />,
    );

    const stateInput = screen.getByLabelText("Last known state");
    await user.type(stateInput, "Temporary edit");
    await user.clear(stateInput);

    await user.click(screen.getByRole("button", { name: "Back" }));

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(onBack).toHaveBeenCalledOnce();
  });

  it("supports keyboard-only navigation, focus trapping, and Escape in the dialog", async () => {
    const user = userEvent.setup();
    const onBack = vi.fn();
    render(<ContinuityPanel onBack={onBack} />);

    await user.type(screen.getByLabelText("Last known state"), "Draft note");
    const backButton = screen.getByRole("button", { name: "Back" });
    backButton.focus();
    await user.keyboard("{Enter}");

    const stayButton = screen.getByRole("button", { name: "Stay" });
    const discardButton = screen.getByRole("button", { name: "Discard" });
    expect(stayButton).toHaveFocus();

    await user.tab();
    expect(discardButton).toHaveFocus();

    await user.tab();
    expect(stayButton).toHaveFocus();

    await user.tab({ shift: true });
    expect(discardButton).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(onBack).not.toHaveBeenCalled();
    expect(backButton).toHaveFocus();

    await user.keyboard("{Enter}");
    expect(screen.getByRole("button", { name: "Stay" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "Discard" })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(onBack).toHaveBeenCalledOnce();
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
