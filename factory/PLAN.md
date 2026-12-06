# Plan

Kept by the deputy (`/deputy`). The factory's process: `.claude/factory/README.md`.

## In flight

## Sketched

### S411 context-editor: upkeep (S408 and S410 leftovers)
Sketched 2026-12-06 ~22:00 UTC by Deputy Paper. Upkeep lane: the main line has no ready part (E1 to E6 done on the mock; the CE demos on real installs wait on agentic-harness A2). Issues, guards first: #13 (guard), #12 (core), then #7, #14, #15, #16 (polish). Outcomes are each issue's own check; the PR body lists `Fixes #<n>` for each, and closes one already fixed on `main` with its commit.
1. Each listed issue's check holds, with a test that fails before the fix where the issue names one (#12's red test, #13's two pins).
2. #7's two accepted risks are recorded in design/TECHNICAL.md section 9 "Not protected"; its polish points are fixed or closed with why.
3. User-sim, on the served page with the agentic-harness mock: J1 and J6 still hold, and #14's four page points are gone (screenshots).
- Touches: `ui/`, `logic/src/lens.rs`, `logic/src/store.rs`, `logic/src/lib.rs`, `logic/src/translator.rs`, `tests/`, `design/TECHNICAL.md` (sections 6, 9). No interface changes. Security boundary: TECHNICAL 9 (`lens.rs`, `store.rs`, `ui/`): the adversary rule decides.
- Constraints: no new capability. #16 follows the deputy decision below.
- Size: upkeep, exempt.

## Done

## Deputy decisions
- 2026-12-06 Paper: S410 P2.2, a cut's heading path keeps naming blocked or outside ancestors ("live ancestors" as TECHNICAL 6 says). A name in a path carries none of the container's text, so blocked stays out of reach. Recorded through #16.

## Human answers

## Waiting on the human

## Friction

## Suite time
