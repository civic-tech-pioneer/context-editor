# Context editor: vision

Why this mod exists and what comes first. With `FUNCTIONAL.md` (what) and
`TECHNICAL.md` (how) it is this mod's spec chain, in that order of truth.
Status: incubating. Drafted from the human's words and accepted by the
human (`LOG.md`).

A person who thinks by talking, about a software specification or any other
body of ideas, shapes a context by speaking to it. Each thing they say
becomes a small, traceable change to a living set of fragments and the
relations between them, and from that set they cut the exact context an
agent receives. Unlike a chat, the structure is kept; unlike a document
editor, the reason for every change is kept.

## Why

Ideas worked out by talking end up scattered over conversations. What was
said, why something changed, and which version holds now get lost. When the
person then hands work to an agent, they assemble its context by hand, and
both what goes in and the order it goes in matter: the human, "Order
matters, and quite a bit too."

Speech can now be transcribed as it is spoken, and an agent can read a
sentence against what already exists and propose the smallest change that
matches it. That makes it possible to talk to the context itself, and to
watch it change as one talks.

## Goals

- **V1 Talk to shape.** A person changes their context by speaking. What
  they say becomes the smallest set of edits, removals and creates that
  matches it.
- **V2 Every change has its reason.** Each change links back to what the
  person said. What they said is kept as an append-only log that never
  changes; the context is a view over it.
- **V3 A change of mind is kept.** When a person reconsiders, the fragment
  gets a new version. The latest version is what a person sees by default;
  earlier versions and the words behind them stay reachable.
- **V4 Structure that fits the work.** The kinds of fragments and the kinds
  of relations between them are the person's to choose, and can be invented
  on the spot by saying so. Presets give a kind of work a head start, such
  as vision, functional and technical documents for software engineering.
- **V5 What is already there is found.** When a person speaks, the editor
  finds whether they talk about a new idea or an existing one, and which
  project, document and section it belongs to. It follows them when they
  switch subjects, brings related fragments into view, and asks when the
  meaning is ambiguous.
- **V6 Exact context for exact work.** While building context, an agent may
  roam the whole of it, find links and name conflicts. When a person wants
  something done in an exact way, they define exactly what the agent gets:
  what is given directly, what may be followed, and what is out of reach.
- **V7 Order fits the reader.** What an agent or a person receives is
  ordered, and the same fragments can be ordered differently for different
  readers and tasks.
- **V8 Seen as it happens.** A person sees each change land while they
  speak, and can replay how the context grew.

## Non-goals

- **VB1** The context never changes in a way that does not trace back to
  something the person said or did.
- **VB2** The editor never limits fragments or relations to a fixed list of
  kinds; a preset only suggests.
- **VB3** What an agent receives from an exact context holds nothing beyond
  what the person sees in it.
- **VB4** The editor never records or keeps the person's voice; it works
  from text.

## Order of work

V1, V2, V3 and V8 come first: a prototype that shows talking to a context,
visibly and in real time. V5 follows inside the same prototype at the scale
of a few projects. V6 and V7 come next, first as one exact context compiled
from the larger one. Everything under Later waits until the prototype has
shown the idea works.

## Success

- A person speaks a few sentences about a new project and sees a project, a
  document and statements appear, each linked to the words behind it.
- A person changes their mind about a statement and sees the same statement
  at a new version, with the old one and both sentences one step away.
- A person switches to an unrelated subject and back, and the editor follows
  both switches.
- An ambiguous sentence leads to a question, not a guess.
- A person replays the log and watches the context rebuild.
- A person cuts an exact context, reorders it by saying so, and gets text
  that holds exactly what they see.

## Later

- A more nuanced way with ambiguous meaning: bringing candidate fragments
  into focus, and proposing changes instead of applying them at once. The
  prototype starts by asking.
- Speech that arrives word by word from a speech program of the person's
  choosing, with changes shown tentatively until the words are final.
- Several people shaping one context.
- Sharing contexts and presets with others, as watane traces others build on.
- An agent that hunts for conflicts across the whole context on its own.
- Measuring how order changes what an agent produces, per task.
