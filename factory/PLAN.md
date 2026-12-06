# Plan

Kept by the deputy (`/deputy`). The factory's process: `.claude/factory/README.md`.

## In flight

## Sketched

### S407 context-editor: Alice talks a new project into being and sees it land (CE1, part E1)
Sketched 2026-12-06 ~15:55 UTC by Deputy Scissors. Main line, first slice of the project. Initiative part: context-editor / E1 ([ledger](https://github.com/civic-tech-pioneer/watane-mods/blob/main/initiatives/context-editor.md), watane-mods ad3a08a). Story CE1 (journey J1): Alice types "New project: bike sharing. Vision: anyone unlocks a bike in ten seconds." and sees a project, a vision document, a section and a statement land live, focus on the statement; "Functionally, the app shows nearby bikes on a map." lands under functional, related to the vision statement by realises. Demo: this mod's page in the watane app on a real install. Builder Claude (rule 4: this project has no `codex_env`), reviewer chosen at review (Codex when its environment reaches this repository, else Claude).
Contract C-agent (agentic-harness provides, this mod consumes), verbatim: "C5 as built: `mods:agent@0.1.0` `sessions`; `start(key, profile, overlay, input)`, the answer read from the session's `message` entries until the `turn` entry ends `idle`; failure as `start` errors or `idle {failed {error}}`; a profile the mod offers and the participant allows"; tests: "C5 conformance (case 86, AGT-J7), run against the kernel and the mock harness".
1. Each line Alice types (or dictates into the field) is appended to an append-only utterance log in the mod's own storage before anything else happens, and is never changed. F-LOG-1, F-LOG-3.
2. One agent turn per utterance, through the kernel's sessions in a tool-less profile the mod offers, turns it into the smallest set of changes from the closed set; each change cites its utterance, and the page shows that the turn runs. F-TRN-1, F-TRN-2.
3. J1 on the mock harness: the two lines above create a project, a vision document, a section and a statement, then a functional statement related by realises; focus lands on the newest statement. F-FRG-1, F-REL-4, F-REL-6, F-FOC-1, F-FOC-2.
4. The graph pane and the document pane show each change land as it is applied, without a reload, and opening a fragment shows the utterance behind it. F-VIEW-1, F-VIEW-2, F-VIEW-3.
5. The same J1 runs end to end through the real kernel route in the user-sim's real watane, the agent side answered by the mock harness, which passes C5's conformance suite; no call waits for a turn to finish.
- Touches: the whole mod (first build): `mod.toml`, `wit/`, `logic/`, `ui/`, `tests/`, `design/TECHNICAL.md`. Interfaces: consumes `mods:agent@0.1.0` `sessions` (C-agent); offers a tool-less profile. Security boundary: design/TECHNICAL.md section 9 (the adversary rule decides).
- Constraints: builds on the agentic-harness mock harness (ledger fake line: the kernel has no release yet, A2). The real-plan demo is done when A2 releases the kernel; that is not this slice's outcome. Graph and any diagram code ship as files of the mod's own page (CSP `script-src 'self'`). Storage has get, put and delete only, at most 4 MiB per value: the mod keeps its own key scheme and does not hold the whole view in one value. Versions, replay, focus switching, ambiguity, labels, lenses and cuts are later slices (E2 to E6).
- Size: the mod's first capability, end to end, well over 1,500 lines.
- spec-check: not run; the spec chain was written and linted (spec-lint passes) and the vision accepted by the human today, and this is the first slice on it.

## Done

## Deputy decisions

## Human answers

## Waiting on the human

## Friction

## Suite time
