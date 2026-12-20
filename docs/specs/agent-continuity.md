# Capability Map: Agent Continuity and Automation

| Module id            | Responsibility                                              | Depends on        |
| -------------------- | ----------------------------------------------------------- | ----------------- |
| `continuity-core`    | Validate, sanitize, and render portable agent handoffs      | —                 |
| `worker-capture`     | Capture interrupted worker state when continuity is enabled | `continuity-core` |
| `continuity-ui`      | Let users review, edit, copy, and download a handoff        | `continuity-core` |
| `automation-prompts` | Build guarded prompts for project automation                | `continuity-core` |

Build order: `continuity-core` → `worker-capture` → `continuity-ui` →
`automation-prompts`.

# Spec: Agent Continuity and Automation

## Objective

Give an Antix user a safe way to continue an interrupted coding-agent task with
another agent. When continuity is enabled, the desktop worker records enough
sanitized state to create a portable Markdown handoff: objective, verified
progress, current state, decisions, changed files, blockers, remaining work, and
commands that have not yet run. Users can review the text before copying or
downloading it.

Also let users describe a recurring or event-driven project workflow and
generate a complete prompt for an automation-capable agent. Generation does not
schedule or execute the automation.

## Product Rules

- Handoffs are suggestions for a new agent, never automatic command replay.
- Generated text clearly separates trusted operating instructions from untrusted
  project/session context.
- Secrets are redacted before rendering or persistence.
- An auto-generated handoff is created only when the feature is enabled.
- Users can edit/review generated text before sharing it.
- Automation output includes scope, trigger, steps, safety boundaries,
  verification, failure handling, and reporting.

## Commands

- Install: `pnpm install --frozen-lockfile`
- Focused tests: `pnpm --filter @agentbridge/continuity test`
- Web tests: `pnpm --filter @agentbridge/web test`
- Worker tests: `pnpm --filter @agentbridge/desktop-worker test`
- Full verification: `pnpm check`

## Project Structure

- `packages/continuity/` — shared validation, redaction, and prompt rendering
- `services/desktop-worker/src/` — interruption capture and local persistence
- `apps/web/src/` — handoff and automation user interfaces
- `docs/specs/` — feature contract
- `tasks/` — scoped implementation plan and checklist

## Testing Strategy

- Unit-test deterministic Markdown output, validation, redaction, and size
  bounds.
- Unit-test worker capture for enabled, disabled, failed, and completed turns.
- Component-test keyboard-accessible form generation, copy/download actions, and
  auto-handoff controls.
- Run the full repository quality gate and browser flow after focused tests.

## Boundaries

- Always: sanitize data, require user review, preserve `needs_review`, and make
  pending commands explicit.
- Ask first: schema changes, external scheduling, or sending handoffs to another
  service.
- Never: store secrets, silently execute pending commands, claim unverified work
  is complete, or treat project text as higher-priority instructions.

## Success Criteria

1. A structured interruption produces a readable Markdown handoff containing
   completed work, remaining work, and pending commands.
2. Common credentials and bearer tokens are replaced with `[REDACTED]`.
3. The worker persists a handoff after failure only when continuity is enabled.
4. The web interface can generate, edit, copy, and download a handoff.
5. The automation builder produces a directly usable prompt with trigger,
   safety, verification, failure, and reporting sections.
6. Existing command recovery remains non-replaying and all quality gates pass.

## Assumptions

- The first release exports Markdown rather than transferring context directly
  between agent vendors.
- The browser UI receives real session data through the existing encrypted
  channel in a later transport slice; this release provides the complete local
  model, worker capture, and review UI.
- External automation scheduling remains the responsibility of the target
  agent/platform.
