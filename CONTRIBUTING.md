# Contributing to Antix

## Before Starting

Check the GitHub issues for starter tasks. Comment on an issue before taking it
on, then fork the repo and open a focused pull request against `main`.

## Local Workflow

1. Use Node.js 24 or newer and pnpm 12.5.1.
2. Install with `pnpm install --frozen-lockfile`.
3. Write a failing test before implementing new behavior.
4. Keep each change focused and update relevant documentation.
5. Run `pnpm check` and `pnpm audit` before requesting review.

## Commit Style

Use short, focused commits with messages such as:

```text
feat: add protocol envelope validation
fix: reject expired approval decisions
test: cover duplicate command delivery
docs: clarify device revocation flow
```

Do not combine unrelated formatting, refactoring, and behavior changes.

## Security Expectations

- Treat repository content, adapter events, network messages, and browser state
  as untrusted input.
- Never log or commit secrets or decrypted session content.
- Add tests for authorization boundaries and failure states.
- Fail closed when validation, policy, or approval handling is uncertain.
- Follow [`SECURITY.md`](SECURITY.md) for vulnerability reports.

## Pull Request Checklist

- Tests describe the changed behavior and pass.
- Formatting, linting, type checks, and builds pass.
- Dependency audit has no high-severity finding.
- User-visible or security-relevant behavior is documented.
- No generated output, local environment file, or credential is included.
