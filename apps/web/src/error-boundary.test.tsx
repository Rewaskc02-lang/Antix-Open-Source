import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ErrorBoundary } from "./error-boundary.js";

function BrokenView(): never {
  throw new Error("test failure");
}

afterEach(() => vi.restoreAllMocks());

describe("ErrorBoundary", () => {
  it("shows a safe recovery action when the application crashes", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    render(
      <ErrorBoundary>
        <BrokenView />
      </ErrorBoundary>,
    );

    expect(
      screen.getByRole("heading", { name: "Antix needs a fresh start." }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Reload Antix" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("No command was sent.", { exact: false }),
    ).toBeInTheDocument();
  });
});
