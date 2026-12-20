# Adapter Terms and Distribution Notes

**Date reviewed:** 2026-11-27 **Purpose:** Product-planning notes, not legal
advice.

## Codex

- Use only the documented Codex CLI, SDK, or app-server integration surface.
- Do not extract, copy, or reuse user authentication tokens outside the
  supported Codex process.
- AgentBridge should let each user authenticate their own local Codex
  installation.
- Do not promise that a ChatGPT plan, API key, model, or feature is available to
  every user; availability depends on the user's account and workspace.
- Before public release, obtain a real legal review of branding, redistribution,
  managed relay use, and enterprise client identification requirements.

Sources:

- [Codex app-server documentation](https://learn.chatgpt.com/docs/app-server)
- [Codex as a platform](https://developers.openai.com/blog/codex-as-a-platform)
- [OpenAI terms and policies index](https://openai.com/policies/)

## Claude Code

- Anthropic distinguishes consumer-plan, commercial/API, and product-specific
  terms.
- A future adapter must use an official CLI or SDK surface and the user's own
  valid authentication.
- Data handling can differ between consumer subscriptions and commercial/API
  accounts; onboarding must not imply a single retention policy.
- Re-review the applicable terms immediately before shipping a Claude adapter.

Source: [Anthropic Legal Center](https://www.anthropic.com/legal)

## Gemini CLI

- Gemini CLI is Apache-2.0 software, but the backing Google service has separate
  terms based on authentication method.
- Google's official notice explicitly warns that third-party software must not
  harvest or piggyback on Gemini CLI OAuth to access backend services.
- A future AgentBridge adapter must run the official CLI as intended or use the
  user's supported Gemini/Vertex API credentials. It must never extract cached
  OAuth credentials.
- Authentication choice changes quotas, terms, and privacy behavior; the UI must
  disclose this.

Source:
[Gemini CLI license, terms, and privacy notices](https://github.com/google-gemini/gemini-cli/blob/main/docs/resources/tos-privacy.md)

## Antigravity

- Public Google material confirms Antigravity CLI and an SDK, but Phase 1 did
  not locate a sufficiently detailed public embedding/redistribution contract.
- Do not commit to a production Antigravity adapter until the SDK contract,
  authentication rules, event/approval APIs, distribution terms, and
  remote-control restrictions are reviewed.
- Treat the installed CLI's print and remote-control flags as discovery
  evidence, not permission to ship an integration.

Source:
[Getting Started with Google Antigravity](https://codelabs.developers.google.com/getting-started-google-antigravity)

## Release Gate for Every Adapter

Before an adapter moves from experimental to supported:

1. Identify the exact official integration surface and supported versions.
2. Confirm authentication is user-owned and no credential is copied or proxied
   improperly.
3. Record applicable consumer/commercial/API terms and data-handling behavior.
4. Confirm trademark and product-name usage.
5. Confirm whether a managed relay, cloud execution, or multi-user service
   changes the terms.
6. Obtain qualified legal review before public commercial release.
