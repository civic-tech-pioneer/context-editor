# Context editor: technical specification

How the context editor does what `FUNCTIONAL.md` says, as a watane mod.
Paths such as `spec/…` and `host/…` are watane's; `agentic-harness/…` is the
agent layer's repository in this collection. The build team owns the design
and may change it, recording why. Origin: `NOTE-prototype-2026-12-06.md`.

## 1. Constraints

Realises: –, motivated by the watane mod model (`spec/TECHNICAL.md` 3, 4).

- A watane 0.2.0 mod: a logic part (an async Wasm component built from Rust)
  and a page. An awaited call can commit its pending state before it asks the
  agent; a later view call sees that state.
- Per call: bounded memory, no threads. A call must not fold a large log from scratch
  on every request; it keeps the folded view in state (section 3).
- The mod's own storage is `watane:host/state` (key to bytes).
- Translation turns use the agent layer's awaited
  `mods:agent/sessions@0.2.0.role-turn` on the participant-allowed
  tool-less profile. A later OpenAI read run uses `sessions.start` with a
  separate participant-allowed read profile (sections 4 and 5.1).
- The context lives in the mod's own storage, `watane:host/state`; other
  mods cannot read it.
- No microphone. Speech in this horizon is the operating system's dictation
  into the page's text input, which needs no authority (VB4).

## 2. Parts

Realises: F-LOG-*, F-TRN-*, F-VIEW-*.

| Part | Reason to exist | Depends on |
|---|---|---|
| store (logic) | Sole writer of the log, the changes and the folded view; validates every change | `watane:host/state` |
| translator (logic) | Awaits one agent role turn per utterance and turns its answer into changes | store; `mods:agent/sessions@0.2.0` |
| read run (logic) | Starts a granted agent session and serves checked, bounded record reads | store; `mods:agent/sessions@0.2.0`; host timers and toolset |
| lens and compile (logic) | Resolves a lens and orders and renders a cut | store |
| page | The log, graph and document panes, replay, lens bar and read-run Start/Stop | logic through `/call` and `/events` |

Rules: only the store writes state. The translator never writes a change
the store has not validated. The page holds no truth: it renders what the
logic returns and folds changes itself only for replay (section 8).

## 3. Model and formats

Realises: F-LOG-1, F-LOG-2, F-TRN-2, F-FRG-1, F-FRG-2, F-FRG-3, F-FRG-5, F-REL-1, F-REL-2, F-REL-4, F-LNS-1.

Event-sourced in three layers: utterances (append-only), changes (append-only,
each citing one utterance), and the view, `fold(changes)`. Nothing writes the
view except the fold. All records are JSON (assumed: a compact binary form
may replace it if size matters).

```
Utterance { seq: u64, at: ms, text: string }
Status    { utt: u64, state: "pending" | "translated" | "asked" | "untranslated", cause?: string,
            touched?: [id], answered?: u64, tries?: u32 }
Change    { seq: u64, cause: { utt: u64 } | { gesture: Gesture }, op: Op }
Gesture   { at: ms, what: "drag", target: id }
Op =
  | create   { id, kind, body, format: "text" | "mermaid" }
  | revise   { id, body }
  | retract  { id }
  | relate   { id, from, to, label }
  | unrelate { id }
  | focus    { ids: [id] }
  | move     { ordering, entry, after?: entry }
  | ask      { question, proposals: [Op] }
  | lens     { id, stuffed: [id], follow: [label], blocked: [id | label] }
  | policy   { lens: id, policy: {name, slots: [{slot, kinds: [kind]}]} | null }
  | preset   { name: "software engineering" | null }
```

- The op set is closed. Kinds and labels are free strings (VB2).
- A fragment's versions are the `create` and `revise` changes on its id, in
  order; version n is the n-th. `retract` adds a tombstone version.
- `cause` is required on every change (VB1). The store rejects a change
  whose utterance does not exist, and accepts a gesture only for `move`
  (assumed: dragging is the first gesture).
- An utterance never changes (F-LOG-2). Its translation status is a
  separate record under its own key, which the store overwrites. It also
  holds the existing fragments the answer said the line is about
  (`touched`, F-FOC-4), for an `asked` utterance the utterance that
  answered its question (`answered`), and the retries so far (`tries`).
- An `ask` change applies nothing: it holds the question and its proposals,
  each checked against the view as if applied in order and kept as the agent
  wrote them (existing ids, temporary names). The fold skips it.
- Taught vocabulary (F-REL-3) is no new record: a label or kind the person
  teaches is a fragment of kind `label` or `kind` whose body is
  `<name>: <how to use it>`, made by an ordinary `create` that cites the
  teaching utterance; it shows, versions and retracts like any fragment, and
  every later turn carries the live ones (section 4).
- Ids are made by the store, never by the agent: `f<n>` for fragments and
  `r<n>` for relations, numbered in order (sequential, so the same
  context and line give the same prompt, which scripted tests and replay
  rely on). In an answer, the `id` of a `create` or `relate` is a temporary
  name that starts with `@` (`@goal`), used at most once; later ops of the
  same answer may refer to it, and the store maps it to the id it makes
  (section 4).

State keys (the view is split, so no value holds the whole context):

| Key | Holds |
|---|---|
| `u/<seq>` | one utterance |
| `s/<seq>` | the status of utterance `<seq>` |
| `c/<seq>` | one change |
| `f/<id>` | one fragment: kind, format, its versions (body, change, utterance), retracted |
| `r/<id>` | one relation: from, to, label, the change and utterance that made it |
| `view` | the index of the fold: its fragment and relation ids, the focus, chosen preset (`null` until chosen), document orderings, the last change folded (`seq`) |
| `head` | the last utterance, change, fragment and relation numbers; the utterance whose question is open (`ask`) |
| `l/<id>` | one lens: cited versions, a removal marker and this lens's cut ordering and optional named policy |
| `roam/mode`, `roam/<run>` | control metadata: chosen lens and expiring grants for agent reads (section 5.1); never a change to the context graph |

In the later read build `r/<id>` retains an unlinked relation with a tombstone;
current code deletes it, so the build migrates past relations from changes.
A retract adds a tombstone version in the model; current code marks the
fragment retracted without storing that version, so the build materializes it
from the cited change. These history-key changes are part of the future build.

Like fragment versions, cited versions accumulate in each `l/<id>` value; enough lens edits
could eventually reach the 4 MiB per-value limit.

## 4. The translation turn

Realises: F-TRN-*, F-FOC-*, F-REL-3, F-REL-5, F-REL-6.

1. Gather: the focus fragments, their neighbours one relation away, the
   fragments whose text shares words with the utterance, the last five
   utterances, the open question if any, the labels and kinds in use, the
   taught labels and kinds (always, also in a narrowed view), and the
   chosen preset (or none). A fresh context starts with no preset. In J1,
   the person explicitly chooses software engineering in the first line. The
   person chooses it by speaking a `preset` op; only the software engineering
   preset is built in, and `null` clears it. Kinds and labels remain free
   with either choice. Under 300 fragments the whole view is sent instead
   (assumed).
   No embeddings.
2. Ask: one awaited `role-turn` call per utterance, with the gathered context
   and the utterance as data, and an instruction to answer with one JSON
   document `{ops: [Op], confidence: 0..1, touched: [id]}` and nothing else.
   `touched` names existing fragments the utterance concerns (F-FOC-4); the
   store keeps it in the utterance's status, and when the answer neither
   creates a fragment nor moves the focus, it moves the focus to the live
   touched fragments if they are not the focus already (F-FOC-3).
3. Validate (the store): the answer parses; every op is of the closed set;
   every referenced id exists or is a temporary name created in the same
   answer; no op touches a retracted fragment except to read it. Any
   failure rejects the whole answer, and the utterance becomes
   `untranslated` with the cause (F-TRN-6).
4. Apply: at confidence 0.7 or more (assumed) and without an `ask`, the
   changes are appended in one call. Otherwise one `ask` change is stored
   with its proposals, the utterance becomes `asked`, and the page draws
   them as proposals. An answer with an `ask` holds no other op (one
   question per utterance), and an ask proposes at least one change; an
   answer below 0.7 without one becomes the ask "Did I read this right?"
   over its ops, or "the agent was unsure" when it has none.
5. The next utterance's turn receives the open question and its proposals,
   and its answer may contain them, changed or not, or none of them
   (F-TRN-5). The next answer the store applies closes the question, even
   one with no ops: the asking utterance records it as `answered`, and its
   changes cite the answering utterance, never the asking one. A failed
   answer leaves the question open; a new ask replaces it.

A translation in progress is an utterance in state `pending` (F-TRN-7).
`submit` appends the line and commits this state, then awaits one
`sessions.role-turn` with key `context-editor:utt:<seq>`, profile
`context-editor`, and the plain text prompt. It applies the returned answer
through the store's validation. `retry` moves an unfinished line to pending,
commits, and awaits a new turn under key `context-editor:utt:<seq>:<tries>`.
Before each turn, `sessions.profiles` registers this mod as a kernel client so
the console can pin its profile (agentic-harness TECHNICAL 2.3, 9.10). A fresh
page marks pending calls from its predecessor untranslated with a retry cause;
after a trap or transport error on submit or retry, the page does the same once
its own queue is empty. A typed WIT refusal needs no recovery. Retry also
accepts a pending call whose caller was lost. Each recovery or retry
advances an attempt number, and an older answer cannot apply after that number
changes.
The page serializes its submitted and retried lines, so the next prompt sees
the previous line's checked changes, while its views, replay and history stay
responsive. Its queued lines are labelled "queued, translating…" while they
wait for their turn. It re-reads on host
`changed` messages and after each awaited call; it never polls for a turn.
The active submit or retry is shown as translating from its page queue until
the awaited call returns; it does not depend on a mid-call host `changed`.
Known limits: two tabs can race within one turn and one host state conflict may
trap; opening a second tab can also supersede the first tab's pending turn.
The attempt number prevents both answers applying. A line queued only
in the page can be lost on reload before its submit begins.
A line submitted while this page's recovery is in flight may finish
untranslated with Retry, on first load or after a failed recovery re-arms it.
A transport error that is actually a host refusal arms recovery; a
refused call in another tab can therefore supersede a live turn.
A failed recovery re-arms and can mark another tab's live line
untranslated, since recovery scans pending rows globally.

A typed `role-error` becomes an untranslated status with a cause in the
person's words that explains whether a profile must be allowed, the agent is
unavailable, or the translation stopped. Internal error and parser details
stay out of the page. A completed answer that fails the closed op check says
the answer contained a change the editor cannot use. The store keeps the
utterance and its retry count. The kernel's
deadline or Stop returns a failed turn through C5-async.

The profile: a tool-less `context-editor` profile, offered by the
companion mod `context-editor-profile` (`profile/`), since a mod that
answers the kernel's `offers` collect cannot also call the kernel (a
collect link is a cycle edge, W34). The instructions travel in the turn's
input, composed by the mod, with the context and the line as JSON data
after them.

On watane 0.2.0 the companion mod exports the async, refusal-bearing
`mods:agent/offers@0.2.0` collect using the kernel's published WIT. The
kernel's manager collects the offer without naming its source. The participant
reviews and adopts the unchanged profile document as `context-editor`, then
allows `local/context-editor` to use that profile. Adoption alone grants no
access. The real-kernel browser journey exercises collection, adoption,
allowing and an utterance turn through that profile.

## 5. Lenses

Realises: F-LNS-1, F-LNS-2, F-LNS-3, F-LNS-4.

Resolution of a lens against the view:

A `lens` op with a new temporary id creates a lens. Reusing its store id changes it; three empty
lists remove it with a cited version. An empty new lens is invalid. The store assigns `l<n>` ids
and keeps each lens under its own key; the view index holds only the ids. A `policy` op names a live lens and gives a nonempty named list of slots, or null to clear it. The policy lives on the lens and its change cites the utterance. A `move` names a live lens or a live document as its ordering and a member fragment as its entry. For a lens, `after` must be a member; absent `after` places the entry first. For a document, the entry is a descendant and `after` must be a sibling in the same section; absent `after` places it first among siblings. Each lens and document has its own ordering. A removed lens cannot be changed.

1. blocked fragments = the listed fragments; a blocked label is never
   followed.
2. stuffed = the listed fragments minus blocked ones.
3. reachable = breadth-first from stuffed over relations whose label is in
   `follow` and not blocked, in either direction (assumed), never entering
   or passing a blocked fragment.

### 5.1 Agent read run (F-LNS-4)

A roaming agent is a separate, person-started read session, not the
translator's `role-turn`. The translator's profile remains tool-less. With no
lens chosen, the person presses Start. The page calls `api.begin-roam(input)`;
only the logic imports `mods:agent/sessions@0.2.0`. The logic makes an
unpredictable 256-bit grant and a run id, stores them under this mod's state,
arms the timer below, commits, then calls `sessions.start(key, profile,
overlay, input-with-grant)`. Here `key` is `context-editor:roam:<run-id>`,
`profile` is `context-editor-reader`, `overlay` is `{}`, and the input is
the person's task plus JSON data containing the grant. That allowed OpenAI
profile names this mod's read toolset. The return is the kernel session id, not a grant. If start fails, the
logic revokes the grant and returns an error. The page never receives the
grant, and an agent answer, utterance or lens op cannot make one. The
participant must allow the read profile for this mod and separately consent
to the Watane read toolset. Those grants alone cannot open the store.

The chosen lens is context-wide control state kept by the store. A successful
`api.select-read-lens(lens)` commits it before the page shows the selection.
Every lens selected on any page, including auto-selection on load, revokes
**all** live roam grants of this context. A successful `api.resolve(lens)` or
`api.compile(lens)` for a lens and the commit of a `lens` op do the same, even
if the page has not drawn the lens yet. `api.end-roam()` revokes all grants
without a run id, so a fresh page can Stop old runs. Returning to no lens
does not restore them: the person must press Start again. An agent read checks
the stored no-lens mode and grant at every call. A document cut is not a lens.

The logic arms `timers.after("roam/" + run-id, 1_800_000)` before it exposes a
grant. A failed arm fails closed. Its exported `timer-sink.fired` revokes the
named grant; Watane host 19.6 keeps timer rows through restart. The grant
also stores `host-info.generation()` from creation. A read refuses a grant
whose generation differs from the current host generation, so a restart fails
closed even before an overdue timer fires. Stop and lens revocation cancel
their timers. Timer delay is a limit on when the firing is scheduled, not a
wall-clock check: if the host cannot fire a due timer while running, revocation
may be late (section 9).

A separate exported `mods:context-editor/read@0.2.0` interface is the only
agent read surface. Watane's toolset routes `<local>:read.list` and
`<local>:read.read` to it (host 19.5, 19.7). The read export accepts only a
host caller with the `agent:` prefix. The first call pins that caller
handle in the grant; a different handle is refused. The host gives the called
mod no attestation that this first handle belongs to the kernel session
returned by `sessions.start`, so this does not settle session binding. Each
call checks that caller, the grant, its host generation, its active state
and the context-wide no-lens mode after
the host's toolset consent check. Missing, revoked and foreign grants share
`not-allowed`. The `api` export remains page-only; no agent can call its
write, view, resolve or compile functions. The read export has no write
function and accepts no context selector.

The future WIT additions to `wit/world.wit` are (the existing `api` and world
remain, with these functions and exports added at the named positions):

```wit
// Add inside interface api:
begin-roam: async func(input: string) -> result<string, string>;
select-read-lens: async func(lens: option<string>) -> result<_, string>;
end-roam: async func() -> result<_, string>;

// Add after interface api:
interface read {
  enum kind { fragment, version, relation, utterance }
  record listing { ids: list<string>, next: option<string> }
  record piece { text: string, revision: u64, next-byte: option<u32> }
  /// @idempotent
  %list: async func(grant: string, kind: kind, after: option<string>, max: u32) -> result<listing, string>;
  /// @idempotent
  read: async func(grant: string, kind: kind, id: string, from-byte: u32, max-bytes: u32, revision: option<u64>) -> result<piece, string>;
}

// Add inside world context-editor-mod:
import watane:host/timers@0.2.0;
import watane:host/host-info@0.2.0;
export read;
export watane:host/timer-sink@0.2.0;
```

`timer-sink` has the host's WIT signature `fired: async func(id: string)`.
The existing `api` stays at `mods:context-editor/api@0.2.0`; this adds
functions to that interface and a separate read export in a later build. The
read result errors are `not-allowed`, `bad-argument` and `unavailable`.

`list` gives at most 64 ids after the exclusive `after` id; `max` is 1..64.
It orders fragment and relation ids by their numeric suffix, utterance ids by
their decimal number, and version ids by the pair (numeric fragment suffix,
numeric version). It validates and compares `after` in that same order.
`next` is the last returned id when more remain; absent `next` ends the kind.
Enumeration includes retracted fragments, unlinked relations, tombstone
versions and all utterances, using head counters and history keys rather than
only live `view` ids. The later build retains relation tombstones and
materializes retract versions and pre-build unlinked relations from their
append-only changes once, so it does not scan all changes on each read.

`read` renders that record as JSON and returns at most 16,384 UTF-8 bytes per
piece (`max-bytes` is 1..16,384). The first call uses `from-byte = 0` and
`revision = none`. Subsequent pieces pass the returned `revision` and
`next-byte`; if a mutable record changed, the next call returns
`bad-argument` so pieces from different revisions cannot splice. A version
and an utterance are immutable; a fragment or relation uses its last change
sequence as revision. A piece ends on a UTF-8 boundary. The result includes
provenance and tombstone state, but no raw state key, status key or grant.
Reads are live, not a transaction-wide snapshot; a new record can appear on
a later listing. This interface performs no store write.

## 6. Cuts and order

Realises: F-PCK-*, F-VIEW-2.

Order is a property of an ordering, never of a fragment.

- **Ordering**: each lens keeps a list of `{entry, after?}` moves. A new move replaces an older
  move for the same entry. Compilation applies them after its default order, placing the entry
  after the named member or first. Unmoved fragments retain their compiled order. The list is
  local to the lens, so a fragment can occupy different positions in two cuts.
- **Policy**: `{name, slots: [{slot, kinds: [kind]}]}`, for example goal,
  background, constraints, specification, task. A fragment falls into the
  first slot that lists its kind; the rest go last. A policy has at most
  16 slots and each slot at most 16 kinds.
- **Cut**: `{lens, policy?, ordering}`. A cut refers to fragments; it does
  not copy them.
- **Document**: a cut with no policy and an authored ordering. Compiling a live document id traverses `part-of` down from it, including every live section and statement under it (F-PCK-10), without following other labels or bringing in siblings outside it. The document and descendants render in pre-order, with siblings in the order of their live `part-of` relations and saved `move` changes applied among siblings. A fragment that becomes part of the document is last in its section until moved. Its moves are stored in the `view` index, apart from lens orderings.

Compile order, in this sequence:

1. Slots of the policy, if any (F-PCK-6).
2. Within a slot: a topological sort on dependency labels, the depended-on
   first (F-PCK-4). The dependency labels are part-of (container first)
   and realises (realised first), with or without a chosen preset. A cycle
   keeps its members in step 3's order.
3. Ties: fragments of one document together, in that document's ordering
   (F-PCK-5); then by first creation. Kinds `vision`, `functional`,
   `technical` and `document` count as documents for grouping.
4. The lens's saved moves override 1 to 3 (F-PCK-7).

Rendering: Markdown. Each fragment is rendered at its latest version, with
`## bikes > Functional > statement` on one line (live ancestors, then the kind), a blank
line, then its body exactly once. A container (a project, a document kind or a section), whose
body is its title, is the heading alone, its title in place of the kind
(`## bikes > Functional > Map`), so the title appears once. Ancestor names have whitespace
collapsed; retracted ancestors are skipped while traversal continues through them. A blocked or
outside ancestor still names the path: only its title appears, none of its other text and none of
its other parts. When a document part has another `part-of`
parent, its heading path may name that parent. A `mermaid` body is enclosed in a `mermaid` code fence. Entries are separated
by one blank line. No ids, versions or utterances appear (F-PCK-2, F-PCK-3).
The page's copy action copies the same string the page shows (F-PCK-9).
The page calls `api.resolve(lens)` for lens membership marks and `api.compile(lens-or-document-id)` for the
Markdown string. Both read the current view and a live lens or document; neither accepts rendered text
from an agent. The page puts that exact string in a DOM `text node` and passes it unchanged to
`navigator.clipboard.writeText` from a Copy button click.

## 7. Page

Realises: F-LOG-3, F-FRG-4, F-FRG-6, F-FOC-1, F-LNS-2, F-VIEW-1, F-VIEW-2, F-VIEW-3.

Three panes and a bar:

- Log: utterances, newest last, each with chips for its changes; pointing at
  one marks what it touched.
- Graph: fragment cards, labelled relations, a focus glow, a version count;
  new and changed elements are marked for about two seconds. A card opens
  its history with differences and utterances.
- Cut: any cut as an outline in its ordering; a document is the cut shown
  by default.
- Bar: the replay control, a cut picker that offers lenses and documents, the chosen preset and cut policy, Compile, Copy, and a read-run Start/Stop control. Policy names a chosen named policy or says none for any picked cut; a document's authored order is not a policy. During replay, preset and policy show their values after the chosen utterance.

The page calls the logic through `/call` and learns of new changes through
`/events` (`host/TECHNICAL.md` 8.4). Library choices for the graph are the
build team's.

## 8. Replay

Realises: F-VIEW-4, F-VIEW-5.

The page receives changes with each view snapshot and folds them itself through
the chosen utterance, including its changes and excluding later ones. The
logic's fold and the page's fold are one specification, tested on the same
fixtures. The full log remains visible during replay; only the
graph, outline and opened fragment history use the historical fold. Submitting an
utterance during replay first returns the page to the present. The page never
writes its historical fold to storage.

## 9. Security

Realises: –, motivated by watane's goal of safe by default, and VB1, VB3.

- Assets: the person's context and its log, including old and retracted text; the person's agent plan; a live roam grant.
- Attackers: text in an utterance or fragment that tries to steer the agent
  (pasted material, a document from elsewhere); an agent answer outside the
  closed op set; a tool caller without a live grant, or an agent that reuses a
  grant after the person selects a lens.
- Boundaries: the store validates every change (section 4, step 3), so an
  agent answer can only express the closed op set on existing ids; an
  `ask`'s proposals pass the same check and are never applied by the store,
  only re-sent as data with the next turn, so a proposal lands only as an op
  of the answer that settles it, citing that answer's utterance;
  taught labels and kinds travel in the prompt as data, like any fragment; the
  translator's profile has no tools and no folder in this horizon (assumed);
  a compiled cut is rendered by the logic from the view, never by the
  agent (VB3); every `api` function answers only the caller `page`. The
  separate `read` export of section 5.1 answers only a host-identified agent
  tool caller with a live, person-started, no-lens run grant, checked on each
  call. It has no write function, and the page-only guard still prevents an
  agent from appending an utterance in the person's name (VB1). Watane's
  per-mod, per-participant state and host toolset consent keep a run in one
  participant's context; the read interface takes no context selector, and
  another installation or participant cannot reuse its grant.
- Files that hold a boundary: `logic/src/model.rs` (the closed op shape), `logic/src/store.rs` (the answer check,
  `parse` and `check`), `logic/src/lib.rs` (`guard`, the caller check),
  `logic/src/lens.rs` (resolves and renders a cut from checked store records),
  `logic/src/translator.rs` (the prompt keeps the person's words and the
  context as data), `ui/app.js` (Copy uses the displayed text), `profile/logic/src/lib.rs` (the offered profile has no
  tools). The later read build adds `wit/world.wit` (separate export),
  `logic/src/lib.rs` (caller and grant checks), `logic/src/store.rs` (read
  grant and record access), and `ui/app.js` (run and lens transitions) to
  this boundary's file list in its implementation commit.
- Not protected: a roaming agent may quote or retain any text it has read,
  including retracted versions and utterances, after the grant is revoked.
  The person explicitly grants the entire context, and selecting a lens stops
  future reads; it cannot erase text already in the session or provider.
- Not protected: if a page crashes without Stop or a lens selection, its
  grant remains usable until its timer fires. A fresh page can call Stop to
  revoke all grants. No page unload event is a security check.
- Not protected: a timer firing delayed while the host is running delays
  expiry; a host restart invalidates the grant immediately by generation.
- Not protected: an agent that misreads an utterance within the op set.
  The person sees every change and its utterance and can revise it.
- Not protected: the participant may allow `local/context-editor` another
  profile, including a read-run profile with tools beyond the read toolset.
  Steering text can use those tools to send read context elsewhere (the same
  kind of accepted risk as another allowed profile with tools). The translator stays tool-less.
- Not protected: a read call already in flight when revocation commits may
  return one final piece; the next call is refused. A contract test must race
  the call and revoke, not only call after revocation.
- Not protected: host 19.5 gives a read tool only `agent:h<30 hex>` as its
  caller, not the owning kernel session id. First-use pinning rejects a
  second handle, but a stolen grant used before its intended session's first
  tool call can pin the wrong handle. This does not meet session binding and
  needs a host or agent-layer interface decision (F1.2, review round 1).
- Not protected: a body's own Markdown can introduce headings in a compiled cut.
- Not protected: an agent answer's `touched` list has no length bound.
- Not protected: a page slowed by a very long history (many versions or many relation changes).
  The page recomputes every version's diff of the open fragment on each render and hover, and
  finds an `unrelate`'s relation by scanning the earlier changes for each chip.
- Not protected: recovery reads every line's status on page load, so a very long log also slows recovery.
- Not protected: document membership and compilation scan fragments and relations per fragment, so many moves in a large context can be slow.

## 10. Decisions

Realises: –, motivated by sections 3 to 6.

| Rule in force | Reason | Cost to undo |
|---|---|---|
| Event-sourced: utterances and changes are append-only; the view is a fold | Provenance, versions and replay all follow from one structure | High: every part reads the fold |
| One closed op set; kinds and labels free | Agent output stays checkable and replayable while structure stays open | Medium: a new op changes the store, the fold and the prompt |
| Every change cites exactly one cause: an utterance or a gesture | That one link is the whole of provenance | High |
| The context lives in the mod's own storage | Enough for one person's prototype; no other mod needs to read it yet | Medium: moving to shared subjects changes the store |
| Order lives in orderings, never on fragments | The same fragment has different positions for different readers | Medium |
| A document is a cut with an authored order | One structure and one pane for what people and agents read | Medium: separating them adds a second structure and pane |
| The store makes ids (`f<n>`, `r<n>`, in order); the agent uses temporary names starting with `@` | The agent cannot invent or collide ids; sequential ids keep prompts reproducible | Low |
| Only the caller `page` may call `api`; agent reads use a separate export | The log is the person's words (VB1); the context is hers alone (section 1) | Medium: combining the exports would change the caller guard |
| Cuts are rendered by the logic, not by an agent | What is copied is what is shown | Low |
| A read run uses a page-created, expiring grant and the host toolset consent | The person controls a whole-context read; selecting a lens must end it at the store | Medium: the later read interface and page lifecycle depend on it |

### Agent read path and later build

The existing host toolset and agentic-harness `agent-tools` path suffice to
route an OpenAI read call. Session binding is unresolved because the host
exposes only the toolset handle to the called mod (section 9).
The read functions are exports of this mod, not new `sessions` functions.
Watane 0.2.0 does not attach toolsets to Claude Code sessions (host 19.5), so
the first build supports an OpenAI profile. Supporting Claude Code would need
a separate Watane host and agent-layer interface slice; it is not required
for F-LNS-4's first build. The participant must allow the read-run profile
for context-editor and consent to the read toolset; the offered translator
profile stays tool-less.

The deputy's later build slice should add the WIT export and toolset setup,
the page's explicit Start/Stop and context-wide lens transition, the store grant
and bounded read functions, and an OpenAI read-run profile path. Contract
checks must show: (1) with no lens and both consents, the agent enumerates
and reads live and retracted fragments, all versions, live and unlinked
relations, and raw utterances across multiple pages (F-LNS-4); (2) a lens chosen or
committed in any tab, Stop, expiry, a forged or foreign grant, a page caller
and a direct mod caller refuse the read export (F-LNS-4, F-LNS-1 to 3); (3) the same agent cannot call
`api.view`, `submit` or `compile`, and a denied read appends no utterance or
change (VB1, VB3); (4) the translator's tool-less profile and existing lens
marks and compiled cuts retain their behavior. The read-caller and racing-revocation checks need a served-host
integration test (extend `tests/j1`), which supplies a real `agent:` tool
caller; `tests/*.json` run as `page` and cover the page-only API. A call
finished before revocation commits may succeed. These are future tests, not
evidence that F-LNS-4 is built by this design slice.
