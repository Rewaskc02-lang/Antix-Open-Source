# AgentBridge Developer Interview Guide

## Goal

Confirm that remote monitoring and approvals solve a frequent enough problem,
and learn which safety guarantees are required before developers will trust the
product.

## Target Participants

- Developers who use a coding agent at least three times per week
- Mix of solo developers, open-source maintainers, and small-team engineers
- Mix of macOS, Windows, and Linux users

## 15-Minute Interview

1. Which coding agents do you use, and how often?
2. Tell me about the last time an agent was running and you walked away from
   your computer.
3. How often does work stop while waiting for your approval?
4. What do you do today to check or control an agent remotely?
5. Which remote actions are essential: prompt, watch, approve, diff, cancel, or
   something else?
6. Which actions would you never approve from a phone?
7. Would you trust a relay that technically cannot decrypt your code? What proof
   would you need?
8. Is self-hosting important enough that you would operate it yourself?
9. Would one interface for multiple agents matter, or do you normally use only
   one?
10. What would stop you from installing this product?

Avoid selling the idea during the interview. Ask for a real recent example
before asking opinions.

## Evidence to Record

- Agent(s) and platform used
- Frequency of unattended runs
- Number of blocked approvals in a typical week
- Current workaround
- Most important remote action
- Biggest trust objection
- Self-hosting preference
- Willingness to try a private alpha
- Direct quote, only with participant permission

## Validation Threshold

Proceed confidently if at least 6 of 10 participants report a recent
unattended/blocked-agent problem and at least 5 would try a secure PWA alpha. If
fewer than 4 report the problem, revisit the product positioning before
expanding scope.

Interviews require user coordination and are not fabricated as part of this
technical phase.
