# Context editor: functional specification

What the context editor does, seen from the person who uses it. Free of
technology. Requirements are cited by id (`F-LOG-1`); each area cites the
goals of `VISION.md` it serves. Statements of what the editor does are
decided requirements; "may" and "can" about a person describe what the
editor allows. Status: incubating.

## 1. Terms

| Term | Meaning |
|---|---|
| context | One space a person shapes: their log, and the fragments, relations, lenses and orderings that the log's changes produce. |
| utterance | One thing the person said or typed and submitted, with the time it was submitted. |
| log | The utterances of a context in the order they were submitted. It only grows. |
| change | One transformation of the context, caused by one utterance or one gesture: create, revise or retract a fragment; relate or unrelate two fragments; move the focus; move a fragment within an ordering; or ask a question. |
| fragment | One piece of the context: a statement, a section, a document, a project, a diagram. It has a kind and a body of text or a text-based diagram. |
| gesture | One direct action of the person on a view, such as dragging a fragment to another position. |
| kind | A free label on a fragment that says what it is (statement, section, requirement, ...). |
| version | One state of a fragment's body. A revision adds a version; the earlier ones stay. |
| latest version | The newest version of a fragment that is not retracted. |
| relation | A labelled link from one fragment to another. |
| label | A free name for what a relation means (part-of, realises, contradicts, ...). |
| preset | A set of kinds and labels suggested for a kind of work. |
| focus | The fragments that recent utterances concern; the default place for the next one. |
| proposal | A change the editor shows but has not applied, while it waits for the person's answer. |
| lens | A saved selection of a context: fragments given directly, labels that may be followed from them, and fragments or labels that are out of reach. |
| stuffed | Given directly to the reader of a lens. |
| reachable | Not stuffed, but reached from a stuffed fragment by following allowed labels. |
| blocked | Out of reach under a lens, whatever links to it. |
| cut | What one reader receives: a selection of fragments, made from a lens, in an order for that reader. The same fragments can be in several cuts, in different orders. Removing a fragment is retracting it, never cutting it. |
| ordering | The order of the fragments in one cut. |
| authored order | An ordering the person arranged by hand, by speaking or by a gesture, instead of one a policy made. |
| policy | A named rule that orders any set of fragments for a kind of reader. |
| compile | Turn a cut into the text a reader receives. |
| roam | Work on the whole context with no lens. |
| replay | Show the context as it was after an earlier utterance. |
| chunk | use fragment |
| node | use fragment |
| pack | use cut |

## 2. Requirements

### 2.1 Speaking (serves V1, V2)

- **F-LOG-1** When the person submits text in the input, typed or dictated,
  the editor appends it to the log as an utterance.
- **F-LOG-2** The editor never changes or removes an utterance in the log.
- **F-LOG-3** The editor shows the log, newest last, with the changes each
  utterance caused next to it.

### 2.2 Translating (serves V1, V5)

- **F-TRN-1** When an utterance is appended, the editor turns it into the
  smallest set of changes that matches it, and applies them.
- **F-TRN-2** Each change cites the utterance or the gesture that caused
  it.
- **F-TRN-3** When an utterance concerns an existing fragment, the editor
  revises that fragment instead of creating a new one.
- **F-TRN-4** If the editor reads an utterance in more than one way, it
  shows the changes as proposals and asks one question instead of applying
  them.
- **F-TRN-5** When the next utterance answers the question, the editor
  applies, adjusts or drops the proposals to match the answer.
- **F-TRN-6** If translating an utterance fails, the editor keeps the
  utterance, marks it untranslated with the cause, and the person may retry
  it.
- **F-TRN-7** While an utterance is being translated, the editor shows that
  it is working on it.

### 2.3 Fragments and versions (serves V2, V3)

- **F-FRG-1** A fragment has a kind and a body of plain text or a mermaid
  diagram.
- **F-FRG-2** When a change revises a fragment, the editor adds a version
  and keeps the earlier ones.
- **F-FRG-3** The editor shows the latest version of each fragment unless
  the person asks for its history.
- **F-FRG-4** When the person opens a fragment's history, the editor shows
  each version, its difference to the one before, and the utterance behind
  it.
- **F-FRG-5** When a change retracts a fragment, the editor hides it from
  the views and keeps it in the history.
- **F-FRG-6** When the person points at an utterance in the log, the editor
  marks the fragments and relations its changes touched.

### 2.4 Relations and structure (serves V4)

- **F-REL-1** A relation has a label, and any label is allowed. (VB2)
- **F-REL-2** A fragment's kind is free in the same way. (VB2)
- **F-REL-3** When an utterance names a new label or kind and says how to
  use it, the editor uses it from then on.
- **F-REL-4** Projects, documents and sections are fragments; a section is
  related to its document, and a document to its project, by part-of.
- **F-REL-5** Where the person chose a preset for a context, the editor
  prefers the preset's kinds and labels when they fit.
- **F-REL-6** The software engineering preset holds the kinds project,
  vision, functional, technical, section and statement, and the labels
  part-of, realises, refines and contradicts.

### 2.5 Focus (serves V5)

- **F-FOC-1** The editor shows which fragments are in focus.
- **F-FOC-2** When an utterance starts an idea the context does not hold,
  the editor creates a fragment for it and moves the focus to it.
- **F-FOC-3** When an utterance concerns fragments outside the focus, the
  editor moves the focus to them.
- **F-FOC-4** When an utterance concerns existing fragments, the editor
  shows those fragments to the person next to its changes.

### 2.6 Lenses (serves V6)

- **F-LNS-1** A person may create, change and remove a lens by speaking;
  a lens is saved in the context and has versions like a fragment.
- **F-LNS-2** While a lens is shown, the editor marks every fragment as
  stuffed, reachable, blocked or outside the lens.
- **F-LNS-3** A blocked fragment stays blocked when a stuffed or reachable
  fragment links to it, and nothing is reached through it.
- **F-LNS-4** While no lens is chosen, an agent that works on the context
  roams: it may read every fragment, version, relation and utterance.

### 2.7 Cuts and order (serves V6, V7)

- **F-PCK-1** When the person compiles a lens, the editor makes a cut of
  its stuffed and reachable fragments.
- **F-PCK-2** A compiled cut holds the latest version of each fragment and
  no history, utterances or other context. (VB3)
- **F-PCK-3** A compiled cut shows each fragment with the path of
  documents and sections it sits in.
- **F-PCK-4** A fragment that another fragment in the cut depends on comes
  before it, unless the cut's policy or the person orders it otherwise.
- **F-PCK-5** Fragments of one document stay together in that document's
  order, unless the cut's policy or the person orders them otherwise.
- **F-PCK-6** Where a cut has a policy, the editor orders the cut by it.
- **F-PCK-7** When the person asks to move fragments within a cut
  ("constraints first"), the editor moves them in that cut's ordering only.
- **F-PCK-8** Two cuts may hold one fragment at different positions.
- **F-PCK-10** A document is a cut with an authored order: it holds the
  sections and statements that are part of it, and compiling it gives the
  document's text.
- **F-PCK-9** When the person copies a compiled cut, the copy is exactly
  the text the editor shows. (VB3)

### 2.8 Seeing and replay (serves V8, V2)

- **F-VIEW-1** The editor shows the context as a graph: fragments, labelled
  relations, focus, and each fragment's number of versions.
- **F-VIEW-2** The editor shows documents as outlines of their sections and
  statements, in each document's order.
- **F-VIEW-3** When changes are applied, the graph and the outlines show
  them arrive, marked as new or changed for a moment.
- **F-VIEW-4** When the person moves the replay control to an utterance,
  the editor shows the context as it was after that utterance.
- **F-VIEW-5** When the person submits an utterance during replay, the
  editor returns to the present first.

## 3. Quality

- A context survives closing and reopening the editor.
- A translation that fails names its cause (no agent allowed, the agent
  refused, the answer could not be read) next to the utterance.
- Changes of one utterance appear together, within a second after its
  translation ends (assumed).
- The editor works with a few hundred fragments per context without the
  person waiting on the views (assumed).

## 4. Journeys

One per success criterion of the vision. Spoken lines are examples.

| Journey | Steps | Requirements |
|---|---|---|
| J1 New project | "New project: bike sharing. Vision: anyone unlocks a bike in ten seconds." A project, a vision document, a section and a statement appear; focus lands on the statement. "Functionally, the app shows nearby bikes on a map." A statement appears under functional, related to the vision statement by realises. | F-LOG-1, F-LOG-3, F-TRN-1, F-TRN-2, F-FRG-1, F-REL-4, F-REL-6, F-FOC-1, F-FOC-2, F-VIEW-1, F-VIEW-2, F-VIEW-3 |
| J2 Change of mind | "Ten seconds is too ambitious, make it thirty." The vision statement gets version 2. Opening it shows both versions, the difference and both utterances. Pointing at the first utterance marks what it touched. | F-TRN-3, F-FRG-2, F-FRG-3, F-FRG-4, F-FRG-6 |
| J3 Switch and return | "Unrelated: my garden needs a watering plan." A second project appears and focus moves there. "Back to the bikes." Focus returns to the bike project. | F-FOC-2, F-FOC-3, F-FOC-4 |
| J4 Ambiguity | With two statements about maps, "drop the map thing" shows the retractions as proposals and one question; the answer settles them. A translation that fails leaves the utterance marked with its cause. | F-TRN-4, F-TRN-5, F-TRN-6, F-TRN-7, F-FRG-5 |
| J5 Replay | Moving the replay control back shows the context as it grew; speaking returns to the present. | F-LOG-2, F-VIEW-4, F-VIEW-5 |
| J6 Exact context | "Make a lens: the functional document, follow realises, block the garden." The graph marks stuffed, reachable and blocked. Compiling shows the cut; "constraints first" reorders it; the copied text matches what is shown. | F-LNS-1, F-LNS-2, F-LNS-3, F-PCK-1, F-PCK-2, F-PCK-3, F-PCK-4, F-PCK-5, F-PCK-7, F-PCK-8, F-PCK-9 |
| J7 New label | "From now on, say a requirement blocks another when it must land first." A later utterance uses blocks, and the editor draws it. | F-REL-1, F-REL-2, F-REL-3 |

## 5. Later

- Speech arriving word by word, with tentative changes drawn until the
  words are final (V1, V8).
- Pinning the versions of a cut and recording which versions went to which
  agent run (V2, V6).
- An agent that hunts for conflicts across the context on its own (V6).
- Comparing what an agent produces from one selection under two policies
  (V7).
- Reordering by dragging: each drag is a gesture, recorded as a change in
  the same way as a spoken move (V7, VB1).
- Who writes policies: by hand, by the agent from speech, or both; decided
  when policies are built (V7).
