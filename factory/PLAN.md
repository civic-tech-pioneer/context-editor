# Plan

Kept by the deputy (`/deputy`). The factory's process: `.claude/factory/README.md`.

## In flight

## Sketched

## Done

### Initiative part: async-first / M3c (copied 2026-12-08 by Deputy Rock): not ready
Ledger: https://github.com/civic-tech-pioneer/watane-mods/blob/main/initiatives/async-first.md (commit 2a0a530). Builds on: M2. Status: agreed 2026-12-08 (round 1 ACCEPT); waits on M2.
Part, verbatim: "M3c: each utterance's turn as one awaited call through C5-async; the once-a-second settle polling goes; the page still shows a running turn and why one failed, in the person's words"
Story AF2, verbatim: "Alice runs agent roles in her apps: rating's agent raters and ranking's comparer agents finish their work, and a context-editor utterance lands its changes; each turn's answer arrives without the app reading in a loop". Demo: "rating's and ranking's showcase one-click demos, context-editor's page".
Contract C-host2 (provider watane), verbatim: "`watane:host@0.2.0`, S434 section 1.3: host streams, `stream-sink`, `stream-producer` and `https-stream` removed; `wasi:http@0.3` to the exact hosts of a mod's grants and account-bound HTTPS for an account the host holds; sessions and toolsets as host resources with today's owner checks; `state.commit`; `timers` kept, `timer-sink.fired` async; collect and subscription functions stay sync. The memory limit only". Contract tests: "watane-dev's Harness fakes and contract tests for async functions (A5); A1's record for the concurrency, cancellation and grant-check facts of D-AF1 and D-AF4".
Contract C5-async (provider agentic-harness), verbatim: "one role or agent turn on the participant's own plan: a tool-less text prompt the caller composes, in a profile it is allowed; its answer with a session or turn id, or a typed failure that keeps not-allowed, refused, unavailable, failed and unreadable apart, as the result of one awaited call; follow the turn live where a page wants; the kernel's deadline and Stop end a turn; dropping the call cancels it. Open for M2: whether a companion mod still offers a profile through the kernel's `offers` collect. Its form is agentic-harness's to design in M2". Contract tests: "owned by agentic-harness: the C5 conformance suite, run against the kernel and the mock harness".
Hold (ledger Decisions, binds this project now): "**the hold** binds every mod part of this initiative. Until its own migration part starts, a project builds no new work on host streams, `https-stream`, host durable requests, or timers used to poll for an answer. Work in flight may finish; timers for other uses stay. Reason: under the clean break the human accepted (C1, watane#528), each such use is rewritten in that project's part; this carries watane's own hold (watane PLAN, 2026-12-08) to the mods. No consult found work in flight that it stops."

## Deputy decisions
- 2026-12-06 Paper: S410 P2.2, a cut's heading path keeps naming blocked or outside ancestors ("live ancestors" as TECHNICAL 6 says). A name in a path carries none of the container's text, so blocked stays out of reach. Recorded through #16.

## Human answers

## Waiting on the human

## Friction

## Suite time
