# Design change log

## 2026-12-14: history out; split check; VISION on its template

The human (Merlijn, 2026-12-14), on the rollout of the capability structure to every mod: "I would
rather have it done consistently."

- history out (M12): slice ids, review rounds, issue numbers, dates and build status left TECHNICAL;
  each rule they carried stays. `[spec] records` set to slice ids.
- TECHNICAL 1 changed: calls have bounded memory and no fuel limit, as in watane.
- TECHNICAL 6, 9: "node" (a rejected term) became "fragment", or a DOM `text node` in backticks.
- deferred: the kernel collecting the companion profile offer, in TECHNICAL Not designed yet.
- split check: none (coupling: the turn, lenses, cuts and replay all read and write the one closed
  op set and fold of TECHNICAL 3, and each cites it more than its own sections; a lens or cut slice
  cannot be built without the store's check and the turn that emits its ops).
- proposed for VISION: "Order of work" as ranked Priorities; the opening note on the spec chain and
  its status removed; Later's opening line (answer: waiting).

## 2026-12-06: vision accepted

The human: "Vision accepted, commit the spec"

- accepted for VISION: V1 to V8, VB1 to VB4, the Later list with the nuanced handling of ambiguity
- status of VISION, FUNCTIONAL and TECHNICAL: incubating

## 2026-12-06: a document is a cut

The human: "A document is a cut with an authored order"

- F-PCK-10 added (said)
- term authored order added; ordering now belongs to a cut only
- F-PCK-7 and F-PCK-8 no longer name documents apart from cuts
- FUNCTIONAL O-1 closed
- TECHNICAL 6: a document is a cut with no policy and an authored ordering; the page's third pane shows cuts

## 2026-12-06: pack renamed to cut

The human, asked to choose among brief, cut and other names for "pack": "Cut"

- term pack renamed to cut; pack kept as a rejected synonym ("use cut")
- ids F-PCK-1 to F-PCK-9 keep their names: ids are never renamed
- FUNCTIONAL O-1 (is a document a cut) stays open

## 2026-12-06: the human's answers on the first draft

The human, on VB5: "I wouldn't call this a non-goal. It's just not the
initial priority. Over time, I certainly want it to be more nuanced: bring
potential context fragments into focus, and/or propose edits rather than
commit at once, etc."
The human, on who writes policies: "A bridge to cross when we get there"
The human, on drag-to-reorder: "It should enter the transformations/operational log indeed"
The human, on running agents from a mod: "Currently, mods can start Claude
and Codex and get responses from them."
The human, on storage: "Mod-specific storage is good for now"

- retired: VB5 (not a non-goal; the nuanced handling of ambiguity moves to VISION Later, proposed)
- F-TRN-4 keeps asking as the prototype's first behaviour
- F-TRN-2 and the term change: a change is caused by an utterance or a gesture; term gesture added
- FUNCTIONAL O-2 closed: who writes policies moves to Later, decided when policies are built
- FUNCTIONAL O-3 closed: a drag is a gesture recorded as a change (Later, with drag itself)
- TECHNICAL O-1 closed: agent turns run through the agent layer, which mods use today
- TECHNICAL O-2 closed: the mod's own storage, "for now"; decision row added
- FUNCTIONAL O-1 (document as pack) stays open

## 2026-12-06: first draft of VISION, FUNCTIONAL and TECHNICAL

The human: "Can you build a spec for this context-editor app"

Drafted from the human's words in the design conversation of 2026-12-06,
recorded in `NOTE-prototype-2026-12-06.md` sections 1 and 10, among them:
"I want to be able to talk to the context"; "My speech should get translated
into transformations of the context (edits, removals, creates)"; "my
utterances form an immutable append-only log. What I imagine the context to
be is also a materialized view over the utterances"; "the types of relations
should be kind of free ... maybe spontaneously invented and explicitly
instructed through my utterances"; "When I want something to be done in an
exact way ... direct/enforced context (prompt stuffing) and reachable
context (connections that can be followed), unreachable context";
"showcasing the concept, visually, in real time"; "Order matters, and quite
a bit too."

- proposed for VISION: the whole document, V1 to V8 and VB1 to VB5 (answer: pending)
- proposed for VISION, not the human's words: VB4 (no voice kept), VB3 (an
  exact context holds nothing beyond what is shown), V7's "differently for
  different readers" (from the human's question, not a statement)
- F-LOG-1 to F-VIEW-5 added (proposed, with the vision)
- deferred: F-LNS-4 in TECHNICAL, Not designed yet
- open: FUNCTIONAL O-1 (document as pack), O-2 (who writes policies), O-3
  (gestures in the log); TECHNICAL O-1 (kernel from a mod today), O-2
  (private state or attitudes)
