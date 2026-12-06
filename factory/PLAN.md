# Plan

Kept by the deputy (`/deputy`). The factory's process: `.claude/factory/README.md`.

## In flight

## Sketched

### S409 context-editor: Alice switches projects, settles an ambiguity and teaches the editor a new label (CE4 + CE5, parts E4, E5)
Sketched 2026-12-06 ~18:25 UTC by Deputy Paper. Main line. Initiative parts: context-editor / E4 and E5 ([ledger](https://github.com/civic-tech-pioneer/watane-mods/blob/main/initiatives/context-editor.md), watane-mods 76fdeb3). Stories CE4 (J3, J4): "switch to a garden project and back; 'drop the map thing' becomes proposals and one question that the answer settles; a failed translation is marked with its cause". CE5 (J7): "'say a requirement blocks another when it must land first' and a later utterance draws blocks". Both build on E1 only (S407, a9f6ef4d) and on the same page as E2/E3 (S408, 3c180dbd), so one slice; E5 alone is too small. Fake: as E1 (the agentic-harness mock; the kernel has no release yet, A2 in flight). Contract C-agent as in S407, verbatim: "C5 as built: `mods:agent@0.1.0` `sessions`; `start(key, profile, overlay, input)`, the answer read from the session's `message` entries until the `turn` entry ends `idle`; failure as `start` errors or `idle {failed {error}}`; a profile the mod offers and the participant allows"; tests: "C5 conformance (case 86, AGT-J7), run against the kernel and the mock harness". Builder Claude (rule 3: the last two builds were Codex), reviewer Codex.
1. After J1, Alice types "Unrelated: my garden needs a watering plan." A second project appears and the focus moves to it; "Back to the bikes." moves the focus back to the bike project. When an utterance concerns existing fragments, the page shows those fragments next to its changes. F-FOC-3, F-FOC-4.
2. With two statements about maps, "drop the map thing" applies nothing: the page shows the retractions as proposals and asks one question. Alice's next utterance answers it, and the editor applies, adjusts or drops the proposals to match; a retracted fragment leaves the views and stays in its history. F-TRN-4, F-TRN-5, F-FRG-5.
3. While an utterance is being translated, the page shows that it is working on it; a translation that fails leaves the utterance in the log marked untranslated with its cause, and Alice can retry it. F-TRN-6, F-TRN-7.
4. Alice types "From now on, say a requirement blocks another when it must land first." A later utterance about two requirements draws a relation labelled blocks between them; any relation label and any fragment kind is accepted, and a label or kind taught this way is used from then on, also after a reload. F-REL-1, F-REL-2, F-REL-3.
- Touches: `logic/` (focus, proposals and questions, taught labels and kinds, retraction), `ui/` (proposal and question display, working and untranslated marks, retry), `tests/`, `design/TECHNICAL.md` where it names proposals, questions and taught vocabulary. Interfaces: none new; C-agent unchanged.
- Constraints: J1, J2 and J5 keep passing unchanged. Proposals and taught labels live in the mod's own storage under its own key scheme, at most 4 MiB per value; a proposal is never applied without the answer that settles it, and every applied change still cites its utterance. One question per ambiguous utterance. Lenses, cuts and compile stay for E6. Leftovers of S408 (context-editor#7) are not in scope.
- Size: two capabilities on one page (focus and ambiguity; labels), about 1,500 lines with tests.
- spec-check: not run; FUNCTIONAL unchanged since S407 (deputy decision). spec-lint at 3c180db reports only M9 on the copied `wit/deps/watane-host/host.wit`, which cites watane's TECHNICAL 19.7: a false positive on a copied file.

## Done

## Deputy decisions

## Human answers

## Waiting on the human

## Friction

## Suite time
