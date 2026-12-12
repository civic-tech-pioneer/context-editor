# Plan

Kept by the deputy (`/deputy`). The factory's process: `.claude/factory/README.md`.

## In flight

## Sketched

### S470 context-editor: cuts ordered by a policy, documents as cuts, a chosen preset
Sketched 2026-12-12 by Deputy Paper. Main line (V6, V7 come next in the vision's Order of work; V4). Builder Codex, reviewer Claude. Traced issues #27 and #28; #26 (F-LNS-4) stays out (not designed: needs a tool-ful agent turn no ledger part offers).
The person shapes what an agent receives: a cut follows a named policy, a document is written and compiled as a cut in its authored order, and a context can carry a chosen preset that the editor's structure follows.
1. The person gives a cut a policy by speaking ("goal, background, constraints, specification, task"); the compiled cut puts each fragment in the first slot that lists its kind and the rest last, and within a slot keeps the dependency and document order of TECHNICAL 6 (F-PCK-6).
2. A document is a cut with an authored order: compiling a document gives its text, holding every section and statement part of it, in the order the person gave; a fragment that becomes part of the document is placed last in its section until moved (F-PCK-10).
3. The person chooses a preset for a context (the software engineering preset of F-REL-6, or none); with it chosen, new fragments and relations take the preset's kinds and labels where they fit; with none chosen, the editor no longer assumes it (F-REL-5).
4. Each choice survives a reload and shows in the page; the copy of a compiled cut stays exactly the text shown (F-PCK-9 unchanged).
- Touches: `logic/` (lens, cut, translator), `ui/`, `tests/`, `design/TECHNICAL.md` 4 and 6. Interfaces: none with another project; the mod's own state keys may gain a preset and a policy field (TECHNICAL 3 records them).
- Constraints: TECHNICAL 6 already designs policy and document; how a preset is chosen is the foreman's design, written into TECHNICAL 4. Fake `role-turn` as the current tests do. `deputy compares` the page against design/ where a design exists. No spec-check of its own: TECHNICAL 6 was reviewed in S410/S465 and the change is inside one project (see Deputy decisions).
- Fixes #27, #28 (Refs only for any id left unbuilt).


## Done


## Deputy decisions
- 2026-12-12 Paper: S470 sketched without its own spec-check: TECHNICAL 6 (policy, document) was reviewed in S410/S465, the preset choice is new design inside this project, and no other project builds on it. Undo: run spec-check on design/ before round 1.
- 2026-12-06 Paper: S410 P2.2, a cut's heading path keeps naming blocked or outside ancestors ("live ancestors" as TECHNICAL 6 says). A name in a path carries none of the container's text, so blocked stays out of reach. Recorded through #16.

## Human answers

## Waiting on the human

## Friction

## Suite time
