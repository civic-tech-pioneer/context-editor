# Plan

Kept by the deputy (`/deputy`). The factory's process: `.claude/factory/README.md`.

## In flight

## Sketched

### S408 context-editor: Alice changes her mind and replays how the context grew (CE2 + CE3, parts E2, E3)
Sketched 2026-12-06 ~17:25 UTC by Deputy Rock. Main line. Initiative parts: context-editor / E2 and E3 ([ledger](https://github.com/civic-tech-pioneer/watane-mods/blob/main/initiatives/context-editor.md), watane-mods 0e0cd6e). Stories CE2 (J2): "make it thirty" gives the statement version 2; both versions, their difference and both utterances show. CE3 (J5): the replay control shows the context as it grew; speaking returns to the present. Both build on E1 (S407, merged a9f6ef4d) and on the same page, so one slice. Fake: as E1 (the agentic-harness mock; the kernel has no release yet, A2 in flight). Contract C-agent as in S407, verbatim: "C5 as built: `mods:agent@0.1.0` `sessions`; `start(key, profile, overlay, input)`, the answer read from the session's `message` entries until the `turn` entry ends `idle`; failure as `start` errors or `idle {failed {error}}`; a profile the mod offers and the participant allows"; tests: "C5 conformance (case 86, AGT-J7), run against the kernel and the mock harness". Builder Codex (rule 3), reviewer Claude.
1. After J1, Alice types "Ten seconds is too ambitious, make it thirty." The turn revises the existing vision statement rather than creating a new one; the statement gets version 2 and the page shows the latest version by default. F-TRN-3, F-FRG-2, F-FRG-3.
2. Opening the statement's history shows both versions, their difference and the utterance behind each. F-FRG-4.
3. Pointing at an utterance in the log marks every fragment and version it touched. F-FRG-6.
4. Moving the replay control to an earlier utterance shows the context as it stood after that utterance (graph and document panes); the log itself never changes or loses an utterance. F-LOG-2, F-VIEW-4.
5. Typing an utterance during replay returns the view to the present first, then applies the new utterance there. F-VIEW-5.
- Touches: `logic/` (versions, history, replay view), `ui/` (history, log marks, replay control), `tests/`, `design/TECHNICAL.md` where it names versions and replay. Interfaces: none new; C-agent unchanged.
- Constraints: J1 keeps passing unchanged. Versions are kept in the mod's own storage under its own key scheme, at most 4 MiB per value. Replay reads the append-only log and is a view only: it never writes a fragment. Focus switching, ambiguity, labels, lenses and cuts stay for E4 to E6.
- Size: two whole capabilities on one page, about 1,500 lines with tests.
- spec-check: not run; the spec chain was linted for S407 today and has not changed since (deputy decision).

## Done

## Deputy decisions

## Human answers

## Waiting on the human

## Friction

## Suite time
