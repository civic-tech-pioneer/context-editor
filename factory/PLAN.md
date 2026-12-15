# Plan

Kept by the deputy (`/deputy`). The factory's process: `.claude/factory/README.md`.

## In flight

### S542: the 0.2.0 kernel collects context-editor's profile offer (async-first M3c2; #40)
Main line (async-first AF2/AF5). Sketched 2026-12-15 by Deputy Rock, without its own spec-check: the contract below was agreed in decompose on 2026-12-15 and the change sits in `profile/` and the TECHNICAL paragraph on the profile. Small on purpose: it is the last step of the offers chain (agentic-harness S539 merged, #345), and it removes the S465 known limit; upkeep #40 rides along. Builder Codex, reviewer Claude; no adversary (no boundary changes: the profile mod only offers a document).
Initiative part: async-first / M3c2 (ledger [initiatives/async-first.md](https://github.com/civic-tech-pioneer/watane-mods/blob/a187631/initiatives/async-first.md), commit a187631), verbatim: `| AF5, AF2 | context-editor | M3c2 (new 2026-12-15): context-editor's profile mod offers its profile in C-offers-async's form, its content unchanged, so the 0.2.0 kernel collects it; the S465 known limit (offer not collected, agentic-harness#298) goes | owns "a person changes their context by speaking; what they say becomes the smallest set of edits, removals and creates that matches it" (the profile its utterance turns run on) | M2c (its published WIT and contract tests) | no | agreed 2026-12-15 (round 1 ACCEPT) | |`
Contract, verbatim: `| C-offers-async | agentic-harness | context-editor (profile mod); any offering mod | `mods:agent/offers@0.2.0`: a companion mod offers profiles to the kernel through a collect the 0.2.0 kernel imports, in the error-bearing form watane's pkg requires of an async-model world's own-slug collect (`profiles` returns `result<list<offered-profile>, watane:host/refusal@0.2.0.code>`), declared `async func`; provider and offering mods use the identical WIT text, async ABI included (the host refuses a mismatch); each offer carries a name, a description and the profile document within the existing bounds; the kernel names no source, adoption writes no access entry, a failed collect or invalid offer fails closed and never blocks the manager. If pkg requires an offering mod's world to be async-model for this export, M3c2 moves the profile mod to it | owned by agentic-harness: the kernel's collect tests with its `factoryoffers` stand-in and a conformance check an offering mod runs against the published WIT | agreed 2026-12-15 (round 1, both parties ACCEPT) |`
Today: `profile/wit/` vendors the old `offers` interface (`profiles: func() -> list<offered-profile>`, sync); the 0.2.0 kernel's collect expects the error-bearing async form, so it never collects this offer and the participant copies the profile by hand (design/TECHNICAL.md, "On watane 0.2.0 the companion mod ...").

1. On watane 0.2.0 with the agentic-harness kernel from main, the kernel's manager lists `context-editor-profile`'s offer (name, description, the unchanged profile document); Alice adopts it on her answer and an utterance turn runs on it, with no hand copy.
2. The profile mod's vendored `offers` WIT is the identical text of agentic-harness's published `mods:agent/offers@0.2.0` (async ABI included), checked by the conformance check the contract names; the host admits it.
3. design/TECHNICAL.md's profile paragraph says the kernel collects the offer; the hand-copy workaround and the S465 known limit are gone.
4. #40: the polish items of the issue (prompt-bound test pins the gathered context; no stale selectedLens after replay; the compile hint during replay), where cheap.
- Touches: `profile/` (wit, logic, tests), `design/TECHNICAL.md` (the profile paragraph), the editor tests and page for #40. Interfaces: none changed of context-editor's own; it adopts C-offers-async.
- Constraints: the profile document's content stays as it is. Builds against agentic-harness main (S539); if pkg requires the offering world to be async-model, move the profile mod to it, as the contract says.
- Protects: main line; #40 polish. PR body: `Fixes #40` if all of it is done, else `Refs #40`; `Refs` the ledger part and agentic-harness#298.

## Sketched

## Done


## Deputy decisions
- 2026-12-12 Paper: S470 sketched without its own spec-check: TECHNICAL 6 (policy, document) was reviewed in S410/S465, the preset choice is new design inside this project, and no other project builds on it. Undo: run spec-check on design/ before round 1.
- 2026-12-06 Paper: S410 P2.2, a cut's heading path keeps naming blocked or outside ancestors ("live ancestors" as TECHNICAL 6 says). A name in a path carries none of the container's text, so blocked stays out of reach. Recorded through #16.

## Human answers

## Waiting on the human

## Friction

## Suite time
