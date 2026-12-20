# Design — Antix

A locked interface system for the Antix remote-agent control app. Product views
should feel like a focused developer workbench: compact, calm, and explicit
about state and risk.

## Genre

Modern-minimal, with a technical and utilitarian voice.

## Macrostructure family

- App pages: Workbench. A persistent product header, one primary task area, and
  a compact secondary status area.
- Onboarding: Guided document. One decision per screen with progress and trust
  information kept close to the action.
- Session views: Workbench. Status and stop controls remain visible above a
  segmented details area.

## Theme

Warm paper surfaces, deep blue-black ink, a limited safety-orange accent, green
for healthy connections, and red only for destructive controls. All exact values
live in `tokens.css` and use OKLCH.

## Typography

- Display: Avenir Next, weight 700, normal style.
- Body: Inter/system sans, weights 400–750.
- Mono: SFMono-Regular/system mono for status, paths, codes, and terminal data.

## Spacing

A named 4-point scale from `--space-3xs` through `--space-3xl`. Product views
use compact spacing; onboarding may use the larger values for pace.

## Motion

- Short, transform/opacity-only feedback using `--ease-out`.
- No decorative entrance sequences.
- Reduced motion collapses transitions to effectively instant feedback.

## Microinteractions stance

- Silent success inside the affected region.
- Clear focus rings and strong disabled states.
- Destructive actions change the actual session state; banners never contradict
  the controls beneath them.

## CTA voice

- Primary: dark filled rectangular button, direct verb first.
- Secondary: paper surface with a clear border.
- Destructive: red outline by default, filled red on hover.

## Per-page allowances

- App views use no decorative enrichment; function carries the interface.
- Onboarding may use restrained typographic composition only.

## What pages must share

The Antix mark, paper/ink palette, orange accent, typography, button geometry,
status language, spacing scale, and focus treatment.

## What pages may differ on

The density and arrangement of the secondary information area, provided the
primary task and safety controls remain unmistakable.

## Exports

The portable CSS export is [`tokens.css`](tokens.css). It is the source of truth
for color, typography, spacing, radius, duration, and easing tokens.
