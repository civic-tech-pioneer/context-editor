# Design note: real-time context editor (prototype) and a transcript source

A record, not a contract (AGENTS.md: contracts vs records). It collects one
design conversation of 2026-12-06 between the human and Claude, so a later
VISION / FUNCTIONAL / TECHNICAL for this mod, and a watane design slice for
the host part, can start from it. Nothing here is decided until the human
says so; "Decided by the human" marks what the human did say.

## 1. The human's intent, in their words (abridged)

- "I want to be able to talk to the context." Speech becomes "transformations
  of the context (edits, removals, creates)".
- Utterances "form an immutable append-only log"; the context is "a
  materialized view over the utterances". Changes "should link back to my
  utterances".
- Fragments are versioned: `x` then later `not x` bumps the fragment's
  version; the default view shows the latest, history stays traversable.
- Relation types are free, "maybe spontaneously invented and explicitly
  instructed through my utterances"; presets (e.g. software engineering:
  vision -> functional -> technical) may be seeded.
- The app finds whether speech concerns a new or an existing idea, moves the
  focus, organises unrelated projects and documents down to sections, and
  asks when ambiguous.
- Slicing: free roaming for an agent while building context; an exact
  context when "I want something to be done in an exact way" - direct
  (stuffed), reachable, unreachable.
- Goal of the prototype: "showcasing the concept, visually, in real time".

## 2. Model

Three layers, event-sourced:

1. **Log**: utterances, append-only, immutable.
2. **Ops**: the agent's translation; immutable; each op cites exactly one
   utterance (this is the whole of provenance).
3. **View**: `fold(ops)`: fragments at their latest version, relations, focus.
   Nothing writes the view directly. Replay = fold up to time t.

- **Fragment**: `id`, `kind` (free label), versions `[{v, body, by_op}]`;
  body is text or mermaid. Retract = a tombstone version, hidden by default.
- **Relation**: `from`, `to`, `label` (free string). Presets only seed the
  label vocabulary the agent is shown.
- **No container type**: project, document and section are fragments joined
  by `part-of`; the document view renders that tree.
- **Op set, closed**: `create`, `revise`, `retract`, `relate`, `unrelate`,
  `focus`, `ask`, `move` (`move` changes an authored order, section 10).
  Kinds and labels are open; the op set is fixed, so agent output is
  checkable and replayable.
- **No position on fragments**: order belongs to views (documents, packs),
  section 10.

## 3. One turn

1. Gather: focus fragments, their 1-hop neighbours, keyword matches, the last
   few utterances. Under a few hundred fragments, send everything; no
   embeddings in v0.
2. Translate: the agent returns `{ops[], confidence}` as structured output.
3. Apply when confident; when not, the agent emits `ask` and the proposed ops
   show as ghosts until the next utterance settles them.
4. A subject switch is a `focus` op.

## 4. Lenses

`{stuffed: fragments, follow: relation labels, blocked: fragments or labels}`,
saved as a fragment in the context.

- Roam (no lens): the agent sees history and versions and may flag conflicts.
- Compile: the lens renders to prompt text, stuffed fragments at their latest
  version only, no history, no provenance; previewed, copied, or handed to an
  agent session.

## 5. Screen

Three panes and a bar:

- Log: utterances with chips of the ops each produced; hover lights what it
  touched.
- Graph: fragment cards, labelled edges, focus glow, version badges, animate
  on change; click shows versions with their utterances.
- Document: the `part-of` tree as an outline, in the document's authored
  order; the same pane shows a pack (section 10); drag or speak to reorder.
- Bar: replay scrubber; lens picker; Compile.

## 6. Demo script (doubles as acceptance)

1. "New project: bike sharing. Vision: anyone unlocks a bike in ten seconds."
   -> project, vision doc, section, proposition; focus lands there.
2. "Functionally, the app shows nearby bikes on a map." -> fragment under
   functional, `realises` edge to the vision statement.
3. "Ten seconds is too ambitious, make it thirty." -> same fragment v2; diff
   and both utterances on click.
4. "Unrelated: my garden..." -> second project, focus jumps; "back to the
   bikes" returns it.
5. "Drop the map thing" with two map fragments -> ghost ops and a question.
6. Scrubber back -> the context rewinds.
7. Lens (functional stuffed, `realises` followed, garden blocked) compiles to
   a clean prompt with no versions.
8. "Constraints first." -> the pack reorders, the compiled prompt changes,
   the scrubber rewinds it (section 10).
9. Stretch, also an experiment: one selection compiled under two policies
   (implementer, test writer), both given to the same agent, outputs side by
   side. Needs the agent turn working end to end first.

Out of v0: multi-user and publishing, embeddings, autonomous conflict hunting
(stretch: a "roam" button), storing audio, diagrams beyond mermaid.

## 7. Speech: what a watane mod can and cannot do

Findings against the spec (not measured):

- **transcribe-rs / whisper-rs as is: no.** Both wrap native code (whisper.cpp,
  ONNX Runtime, Metal); a mod's logic part is a Wasm component with no native
  code (V5).
- **Whisper in the logic part: batch at best.** Host 6.2 limits: 64 MiB memory
  per instance, 5e9 fuel and 10 s per call, threads off (Q17), a new instance
  per call (model reloaded every call), no GPU. whisper-tiny might transcribe
  one finished clip per call; streaming partials (re-encoding every 1-2 s) do
  not fit.
- **The page: blocked twice.** The mod page CSP (host TECHNICAL, line ~1523)
  has `script-src 'self'` without `'wasm-unsafe-eval'`, so WebKit will not
  compile Wasm there; `app/` has no microphone usage description or
  media-capture handling, so `getUserMedia` fails. Speech recognition in the
  webview presumably fails the same way (unverified).
- Stopgap for the prototype: macOS system dictation into the text box (no
  authority needed).
- Unmeasured; a probe would run candle whisper-tiny built for
  `wasm32-wasip2` under wasmtime with the host's exact limits.

## 8. Transcript source: an application-level integration

The human: "the best we can do for the host is not to expose necessarily an
OS level feature, but an application level feature"; FluidVoice "can do
real-time transcription with good accuracy"; "it regularly re-interprets
what it has heard ... the last sub-sequence is kind of mutable"; "the host
should ideally not come with all kind of apps like this".

**Fit.** watane has no "host-level mods"; it has host interfaces that
integrate external programs, consumed by ordinary Wasm mods. Precedent: the
Claude Code integration (host 19.3: the host runs `claude`, version check,
consent, output as a host stream). So:

- Host: one **generic `transcript-source` interface** and a small protocol any
  speech app can speak; watane ships no app.
- A FluidVoice fork is one adapter, kept outside watane. FluidVoice is GPLv3;
  a separate process over a protocol keeps watane at arm's length.
- The context mod stays pure Wasm and consumes the stream.
- V5: the microphone stays with the speech app under macOS's own prompt; the
  mod only receives text.

**Stream shape.** Host streams (19.2) are ordered, lossless, numbered,
append-only; items up to 4 MiB; each batch is a fresh top-level call. The
mutable tail goes inside the item:

```
{ seq, commit: ["words now final"], tail: "current guess, may change" }
```

Each item replaces the previous `tail`; `commit` only grows. The fork emits
the boundary (words older than the recognizer's re-decode window). If
FluidVoice only re-sends whole text, the adapter derives the boundary from the
prefix stable over the last few revisions.

**Two tiers in the mod.**

| Tier | Source | Stored | Ops |
|---|---|---|---|
| Committed | `commit` words grouped into an utterance at a pause or sentence end | in the log | committed, citing the utterance |
| Tentative | `tail` | no | speculative, drawn as ghosts, dropped on every change |

- Debounce: a speculative agent turn only after the tail has been stable for
  about 600 ms; cancel it when the tail changes (a Claude turn takes seconds).
- Promote, don't recompute: an utterance that commits with exactly the text a
  speculative turn used promotes those ops; otherwise run the turn on the
  committed text.
- The logic part consumes the stream (sole writer of the log) and forwards to
  the page over a mod stream for live display.

## 9. Open points

1. **Who starts the speech app.** Host-launched (like `claude`) makes macOS
   attribute the microphone to watane: watane then needs a usage description
   and its own prompt. App runs on its own and connects in: the permission
   stays with the app. Recommended: the latter.
2. **Who may connect.** Transcripts become "the human's words" in agent
   prompts, so this channel is an injection route. A socket in watane's home
   with owner-only permissions puts it at the trust level of the existing
   local API; the mod still treats transcripts as data. A new grant with a
   consent: a watane design slice touching the security model (spec
   TECHNICAL 6). Adding a grant does not weaken a check.
3. **FluidVoice streaming is unconfirmed.** Public sources describe
   near-instant Parakeet transcription, none a streaming interface; exposing
   the commit boundary is fork work.
4. **Agent layer from a mod.** The speculative and committed turns need a mod
   to run Claude turns through the agent layer (agentic-harness kernel);
   whether that works today was not checked. It decides where the first
   build runs: as a watane mod on the kernel, or standalone first.

Sources: FluidVoice README (github.com/altic-dev/FluidVoice); watane
`spec/TECHNICAL.md` 4, 6; `host/TECHNICAL.md` 6.2, 19.2, 19.3; `app/TECHNICAL.md`.

## 10. Order and packs

From the fork session "Agent provisioning fragment ordering", same day. It
supersedes a draft there that put position keys on `part-of` edges, which
made a document's order *the* order.

**The human's concern.** "For provisioning an agent, it's not enough to have
a bunch of chunks of text. Order matters, and quite a bit too." Inputs vary:
one document with a near-fixed order, several documents together, pieces
pulled from the large context "that don't necessarily have an intrinsic
order (but maybe it doesn't matter then as much?)", and sub-fragments "to
finetune exactly the relevant details that an agent receives". And: "Are
there cases where the order that I want to use for one task / agent is
different than another one? Because that would speak against the idea of
the ordering living in the context (even though there are undoubtedly
use-cases for that as well)."

**Order differs per reader.** The same fragments want different orders for
an implementer (architecture, interfaces, then behaviour) and a test writer
(acceptance criteria first, architecture as background); for a human reading
top-down and a consistency checker (conflicting claims side by side); for
cost (prompt caching wants stable parts first, changing parts last); and per
model.

**Proposed: order belongs to a view, not to a fragment.** Fragments carry
content, versions and relations, no position. Orderings are objects in the
context, versioned and with provenance like everything else (written by ops
that cite utterances). Test: two views show the same fragment at different
positions and neither is wrong. `part-of` still says what belongs where;
the view says in what order.

Three kinds of order:

1. **Authored**: a person arranged it, mainly for documents people read. It
   belongs to that document or pack, not to its fragments. Fractional
   position keys ("a0", "a0V") per entry: an insert writes one key and never
   renumbers. Changed by `move`.
2. **Policy**: a rule bound to a role or task type ("test writer: criteria,
   interfaces, background"; "cache-friendly: stable first"). Written once,
   applied to any selection; expected to be the common case for agents.
   Presets can define slots (goal -> background -> constraints -> spec ->
   task); fragments fall into a slot by `kind`.
3. **Override**: a one-off change to one pack ("this time, the safety
   constraint first").

Fallback under any policy: dependencies before dependents (definitions
before use; vision before what `realises` it), topologically sorted on
directional relations; then pieces from one source together, in that
source's order; then task and hard constraints at the start or end,
background in the middle. Ties among truly independent facts matter little:
the human's hunch holds for that tier only.

**The pack.** What an agent receives: an ordered document of references
(transclusions), not a set and not plain text.

- Compile = selection (lens: stuffed / follow / blocked) -> policy order ->
  overrides. This refines section 4's Compile.
- A reference follows the latest version or is pinned to one. Compile can
  pin all and record which versions went to which agent run, so provenance
  reaches agent output.
- Sub-fragments: reference a leaf fragment, rendered with its breadcrumb
  (`bikes > functional > map`). Smaller than a fragment: split it (an op);
  never reference character ranges, they break on the next revision.
- Several documents in one pack: whole sections and single propositions
  side by side, in the pack's order.

New object kinds: ordering (authored, per document or pack), ordering policy
(per role), pack (selection + policy + overrides; compiles to prompt text).

**Proposed in the parent session: one structure.** A document is a pack with
a "for humans" policy plus an authored order. One structure and one pane
mode instead of two.

Open:

1. Whether policies are hand-written rules, agent-written from speech, or
   both.
2. Whether documents and packs are one structure (proposed above; not yet
   decided by the human).
