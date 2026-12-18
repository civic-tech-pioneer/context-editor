# Plan

Kept by the deputy (`/deputy`). The factory's process: `.claude/factory/README.md`.

## In flight

## Sketched

### S577: design the agent's read path over a context (F-LNS-4, roam; design slice)
Sketched 2026-12-18 (Deputy Scissors) from the survey of 2026-12-17: F-LNS-4 (Priority 3, exact context) is the one untraced-then-held requirement here (#26). TECHNICAL 5 says "an agent with read tools over the store is not designed yet (section 10)", and section 9 says every `api` function answers only the page: a read path for agents moves a security boundary, so it is designed and reviewed before code. Builder Codex, reviewer Claude.
1. TECHNICAL 5 (roam) and 9 say how an agent that works on the context reads every fragment, version, relation and utterance while no lens is chosen, and only then: through which interface (an export of this mod's logic, a toolset the agent layer offers, or another), on whose explicit grant, and what it can never do (write, append in the person's name, read another person's context).
2. Whether the agent layer (agentic-harness) needs a change for it, and if so the exact interface, written so a `/decompose` part can copy it verbatim; if none, why the existing toolset grant suffices.
3. Section 9's assets, attackers and "Not protected" lines updated for the read path; a weakened check is not designed in but put to the human with options.
4. The build slice's outcomes and contract tests, so the deputy sketches it on merge.
- Touches: `design/TECHNICAL.md` (5, 9, 10), `design/FUNCTIONAL.md` only through spec-change. No code.
- Constraints: a lens (F-LNS-1 to 3) keeps its meaning: when a lens is chosen, roam ends. The translator's own profile keeps no tools and no folder unless the design says why.

## Done


## Deputy decisions
- 2026-12-18 (Deputy Scissors) S577 sketched without its own spec-check: a design slice over TECHNICAL 5, 9 and 10, which it rewrites; a weakened check goes to the human. Undo: spec-check design/ before round 1.
- 2026-12-15 (Deputy Rock) S542 merged on r2 approve (r1 1/4, r2 0/0; user-sim ACCEPTED). Accepted: another profile allowed for the editor may have tools (Not protected, TECHNICAL 9).
- 2026-12-12 Paper: S470 sketched without its own spec-check: TECHNICAL 6 (policy, document) was reviewed in S410/S465, the preset choice is new design inside this project, and no other project builds on it. Undo: run spec-check on design/ before round 1.
- 2026-12-06 Paper: S410 P2.2, a cut's heading path keeps naming blocked or outside ancestors ("live ancestors" as TECHNICAL 6 says). A name in a path carries none of the container's text, so blocked stays out of reach. Recorded through #16.

## Human answers

## Waiting on the human

## Friction

## Suite time
