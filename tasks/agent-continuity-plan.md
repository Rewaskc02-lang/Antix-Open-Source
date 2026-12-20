# Implementation Plan: Agent Continuity and Automation

## Architecture Decisions

- Use a dependency-free shared package so browser and worker render identical
  handoffs.
- Persist auto-handoffs locally with owner-only file permissions.
- Keep pending commands as inert Markdown; the receiving agent must verify them.
- Build separate focused UI panels rather than enlarging the session component.

## Delivery Slices

1. Shared model, validation, redaction, and deterministic renderers.
2. Desktop-worker capture and safe local persistence.
3. Reviewable handoff UI with opt-in automatic capture control.
4. Automation-prompt UI.
5. Full quality, security, accessibility, and browser verification.

## Risks and Mitigations

- Missing context: distinguish verified, reported, and pending information.
- Secret leakage: sanitize every string at the rendering boundary.
- Unsafe replay: label commands as unexecuted and require fresh inspection.
- Oversized prompts: enforce bounded lists and text sizes.
- Prompt injection: delimit project context and instruct the new agent to treat
  it as untrusted data.
