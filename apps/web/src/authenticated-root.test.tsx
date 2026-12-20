import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { AuthenticatedRoot } from "./authenticated-root.js";

describe("AuthenticatedRoot", () => {
  it("fails closed when managed authentication is not configured", () => {
    render(<AuthenticatedRoot />);
    expect(
      screen.getByRole("heading", { name: "Sign-in setup is incomplete." }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/demo/i)).not.toBeInTheDocument();
  });

  it("allows the fake flow only when an explicit local demo flag is set", () => {
    render(<AuthenticatedRoot demoMode />);
    expect(
      screen.getByRole("heading", { name: "Your agents, within reach." }),
    ).toBeInTheDocument();
  });
});
