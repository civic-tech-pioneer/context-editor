# Plan

Kept by the deputy (`/deputy`). The factory's process: `.claude/factory/README.md`.

## In flight

## Sketched

### S465 context-editor: an utterance lands through one awaited agent turn on watane 0.2.0 (async-first M3c)
Sketched 2026-12-12 by Deputy Scissors. Main line: AF2 (rank 3); M3c is ready and touches no part in flight. Builder Codex, reviewer Claude. Initiative part: async-first / M3c (below, with its contracts verbatim).
1. Alice speaks an utterance in context-editor on watane 0.2.0 (the mod and its page on `watane:host@0.2.0`); its changes land, each citing the utterance, through one awaited agent turn (C5-async), with no once-a-second settle polling; while the turn runs the page shows it is working (F-TRN-1, F-TRN-2, F-TRN-7).
2. Two utterances spoken back to back are translated in the order spoken, the second seeing the first's changes, and the page keeps answering (view, replay, history) while a turn is awaited; no change lands twice or out of order (F-TRN-3, F-VIEW-3).
3. A turn that fails (not allowed, refused, unavailable, failed, unreadable, or ended by the kernel's deadline or Stop) leaves the utterance kept and marked untranslated with the cause in the person's words, and a retry works (F-TRN-6).
4. An ambiguous utterance still shows proposals and one question, and the answer settles them, on 0.2.0 (J4: F-TRN-4, F-TRN-5).
5. The companion profile mod still offers its profile to the 0.2.0 kernel, on whichever version the kernel collects, shown by a test against the released or mock kernel.
- Touches: `wit/` (world and deps at 0.2.0), `logic/`, `ui/`, `profile/` (only if outcome 5 needs it), `tests/`, `design/TECHNICAL.md`, `.github/workflows/` (the watane pin). Interfaces: `mods:context-editor/api` goes async, unchanged in meaning (its only caller is its own page); consumes C5-async as built.
- Constraints: build on the real C5-async of agentic-harness main and its mock harness, no fake of the kernel of your own. Pin watane `v0.1.5-rc.5` or later (it carries the 0.2.0 host, as system-one, blog-based and agentic-harness do). Whether `settle` stays as a no-op or goes is the foreman's call; the page and `tests/*.json` follow. The hold (ledger Decisions): no host streams, `https-stream` or timers that poll. spec-lint fails today only on two M9 lines in the copied watane WIT (`wit/deps/watane-host/host.wit:146`, `profile/wit/...`), which this slice re-copies; spec-check not run (first sketch of this lane since 2026-12-06).
- Size: a migration of the whole mod across logic, page and tests; about 1,500 lines with tests.

### Initiative part: async-first / M3c (copied 2026-12-08 by Deputy Rock; widened 2026-12-12): ready 2026-12-12
Ledger: https://github.com/civic-tech-pioneer/watane-mods/blob/main/initiatives/async-first.md (commit 3435dc4). Builds on: M2. Status: ready 2026-12-12 (Deputy Scissors): M2's C5-async realized by agentic-harness S424 (949f7879) and S425 (2549200d); built as S465.
Part, verbatim: "M3c: each utterance's turn as one awaited call through C5-async; the once-a-second settle polling goes; the page still shows a running turn and why one failed, in the person's words; its own callable functions async; its companion profile mod moved to 0.2.0 in time for R"
Story AF2, verbatim: "Alice runs agent roles in her apps: rating's agent raters and ranking's comparer agents finish their work, and a context-editor utterance lands its changes; each turn's answer arrives without the app reading in a loop". Demo: "rating's and ranking's showcase one-click demos, context-editor's page".
Contract C5-async (provider agentic-harness), verbatim: "one role or agent turn on the participant's own plan: a tool-less text prompt the caller composes, in a profile it is allowed; its answer with a session or turn id, or a typed failure that keeps not-allowed, refused, unavailable, failed and unreadable apart, as the result of one awaited call; follow the turn live where a page wants; the kernel's deadline and Stop end a turn; dropping the call cancels it. Open for M2: whether a companion mod still offers a profile through the kernel's `offers` collect. Its form is agentic-harness's to design in M2". Contract tests: "owned by agentic-harness: the C5 conformance suite, run against the kernel and the mock harness".
Contract C-host2 (provider watane): as in the ledger (`watane:host@0.2.0`, S434 section 1.3), unchanged.
Open (ledger, for agentic-harness): until R, does the 0.2.0 kernel still collect `mods:agent/offers@0.1.0` from a 0.1.0 companion mod? If not, this slice moves the profile mod too.


## Done


## Deputy decisions
- 2026-12-06 Paper: S410 P2.2, a cut's heading path keeps naming blocked or outside ancestors ("live ancestors" as TECHNICAL 6 says). A name in a path carries none of the container's text, so blocked stays out of reach. Recorded through #16.

## Human answers

## Waiting on the human

## Friction

## Suite time
