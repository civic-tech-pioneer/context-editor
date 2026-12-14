# Plan

Kept by the deputy (`/deputy`). The factory's process: `.claude/factory/README.md`.

## In flight

## Sketched

### S516 context-editor: upkeep (S465 known limits, S473 replay picker) and pin F-LNS-4
Sketched 2026-12-14 by Deputy Scissors. Upkeep lane (exempt from the size rule). Builder Codex, reviewer Claude.
1. design/TECHNICAL.md 4 "Known limits" records R4.1, R4.2 and R4.3 as #25 words them; the queued twin shows as translating from its first render (P4.1), and a finished turn sends one api.view call, not two (P4.2). Fixes #25.
2. During replay the cut picker offers only lenses and documents that exist at the replay position, and "Whole context" reads as it did before S473 (no "Policy: none"). Fixes #36.
3. A test named for F-LNS-4: with no lens chosen, an agent working on the context reads every fragment, version, relation and utterance. If the behaviour is missing, build it. Fixes #26 only if F-LNS-4 is built and pinned; else Refs #26 with what is open.
- Touches: `ui/`, `logic/` (only if F-LNS-4 needs it), `tests/`, `design/TECHNICAL.md` 4.
- Constraints: no change to policy or lens semantics beyond F-LNS-4 (TECHNICAL 6, 8 stand); R4.1 to R4.3 are recorded, not fixed. Protects: polish (#25, #36), core (F-LNS-4 pin).

## Done


## Deputy decisions
- 2026-12-12 Paper: S470 sketched without its own spec-check: TECHNICAL 6 (policy, document) was reviewed in S410/S465, the preset choice is new design inside this project, and no other project builds on it. Undo: run spec-check on design/ before round 1.
- 2026-12-06 Paper: S410 P2.2, a cut's heading path keeps naming blocked or outside ancestors ("live ancestors" as TECHNICAL 6 says). A name in a path carries none of the container's text, so blocked stays out of reach. Recorded through #16.

## Human answers

## Waiting on the human

## Friction

## Suite time
