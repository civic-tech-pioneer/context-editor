# Plan

Kept by the deputy (`/deputy`). The factory's process: `.claude/factory/README.md`.

## In flight

## Sketched

### S410 context-editor: Alice makes a lens and copies an exact context (CE6, part E6)
Sketched 2026-12-06 ~19:30 UTC by Deputy Scissors. Main line. Initiative part: context-editor / E6 ([ledger](https://github.com/civic-tech-pioneer/watane-mods/blob/main/initiatives/context-editor.md)). Story J6 (Exact context): "Make a lens: the functional document, follow realises, block the garden." The graph marks stuffed, reachable and blocked. Compiling shows the cut; "constraints first" reorders it; the copied text matches what is shown. Builds on E1 (S407) and the page of E2 to E5 (S408, S409, 5028f57d). Fake: as E1 (the agentic-harness mock; the kernel release is A2, in flight). Contract C-agent as in S407, verbatim: "C5 as built: `mods:agent@0.1.0` `sessions`; `start(key, profile, overlay, input)`, the answer read from the session's `message` entries until the `turn` entry ends `idle`; failure as `start` errors or `idle {failed {error}}`; a profile the mod offers and the participant allows"; tests: "C5 conformance (case 86, AGT-J7), run against the kernel and the mock harness". Builder Codex (rule 3: S409 Claude, S404 Codex, so one of the last two was Claude), reviewer Claude.
1. Its first task proves, in the real watane app, that the mod's page can put text on the clipboard (W-copy); if it cannot, the build stops and says so (`BLOCKED S410`) before any lens work.
2. Alice says "Make a lens: the functional document, follow realises, block the garden." A lens is saved in the context with versions like a fragment, and can be changed and removed by speaking; while it is shown, every fragment is marked stuffed, reachable, blocked or outside, and a blocked fragment stays blocked even when a stuffed or reachable one links to it, and nothing is reached through it. F-LNS-1, F-LNS-2, F-LNS-3.
3. Compiling the lens shows a cut of its stuffed and reachable fragments: the latest version of each, no history or utterances, each with its path of documents and sections; a fragment another depends on comes first, and fragments of one document stay together in its order. F-PCK-1, F-PCK-2, F-PCK-3, F-PCK-4, F-PCK-5.
4. "Constraints first" moves fragments in that cut's ordering only; a second cut can hold the same fragment at another position. F-PCK-7, F-PCK-8.
5. Copying a compiled cut puts exactly the text the page shows on the clipboard. F-PCK-9.
- Touches: `logic/` (lenses, reachability, cuts and their ordering), `ui/` (lens marks on the graph, the cut view, copy), `tests/`, `design/TECHNICAL.md` where it names lenses and cuts. Interfaces: none new; C-agent unchanged. W-copy is the watane page's clipboard (watane side, nothing new expected; if it is missing, that is the BLOCKED in outcome 1).
- Constraints: J1 to J5 and J7 keep passing unchanged. F-LNS-4 (roaming agent), F-PCK-6 (cut policies) and F-PCK-10 (documents as authored cuts) are not in this slice. Lenses and cuts live in the mod's own storage under its own key scheme, at most 4 MiB per value; every change still cites its utterance.
- Size: one capability (exact context), about 1,500 lines with tests.
- spec-check: not run; FUNCTIONAL unchanged since S407 (deputy decision, as S409).

## Done

## Deputy decisions

## Human answers

## Waiting on the human

## Friction

## Suite time
