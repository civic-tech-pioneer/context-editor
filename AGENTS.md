# context-editor: where things are, for agents

A watane mod where a person talks to a context: each line becomes a few changes from a closed set,
each citing the line, over versioned fragments and freely labelled relations.

## Find the right document

| You need | Read |
|---|---|
| Why, what comes first, non-goals | `design/VISION.md` |
| What it does, journeys | `design/FUNCTIONAL.md` |
| How: parts, formats, the turn, security | `design/TECHNICAL.md` |
| What is built, what is next | `factory/PLAN.md`; one task's brief: `factory/tasks/<id>.md` |
| How the build process works | `.claude/factory/README.md` |
| watane's mod rules (page, WIT, crates, tests) | `profile/AGENTS.md` (the template guide `watane-dev new` writes) |

The chain decides: VISION, then FUNCTIONAL, then TECHNICAL, then code. When two disagree, fix the
lower one. `design/NOTE-*.md` and `design/LOG.md` are records, not contracts.

## Layout

| Path | What | Shipped |
|---|---|---|
| `mod.toml`, `wit/world.wit` | the mod and its contract (`api`); imports `mods:agent/sessions` | yes |
| `wit/deps/agent/world.wit` | the agent layer's WIT as `watane-dev add <agentic-harness>/mock` writes it | yes |
| `wit/deps/watane-host/host.wit`, `deps.json` | watane-dev's; do not edit | yes |
| `logic/src/` | Rust: `store.rs` (log, changes, fold, the answer check), `lens.rs` (resolve and compile), `translator.rs` (the turn), `lib.rs` (the `api`) | yes |
| `ui/` | the page: plain script files, no library, no build step | yes |
| `tests/*.json` | contract tests (`watane-dev test`), with `fakes` for `mods:agent/sessions` | no |
| `tests/j1/` | J1 to J7's lines end to end on a served watane with the mock harness (slow) | no |
| `profile/` | the companion mod `context-editor-profile` that offers the tool-less profile (TECHNICAL 4) | its own mod |

Crates: only serde, serde_json and wit-bindgen at watane-dev's allowlisted versions; no build
script, procedural macro of our own, `.cargo/` or toolchain file in `logic/`. Each source file
starts with a `//!` line naming the TECHNICAL section that owns it.

## Tests

| Level | Command | Time |
|---|---|---|
| Gate (CI's `gate` check) | `.claude/factory/check.sh <task>`: Markdown links, `watane-dev doctor`, `watane-dev test` (Rust unit tests as Wasm, `tests/*.json`) | ~1 min |
| Page functions | `node --test 'ui/*.test.js'` | seconds |
| Profile mod | `watane-dev test --json --dir profile` | ~30 s |
| J1 to J7 with the mock (slow) | `node tests/j1/run.mjs` (needs watane-dev, git, Node with `playwright`, Chromium): clones the agentic-harness mock at a pinned commit, runs its contract test, serves this mod linked to it, scripts each answer under the exact inputs of `logic/src/j1.rs`, and types the lines in Chromium (one line’s script is installed only after it failed, to retry it). `AGENT_MOCK_DIR` uses a local mock; `J1_SCREENSHOT=<png>` keeps a picture | ~55 s |
| J1 to J7 with the real kernel (slow) | `node tests/j1/real.mjs` (also needs `fake-claude` built from pinned Watane source; cloud-setup does not install it): builds the agentic-harness main kernel at a pinned commit, collects and adopts the companion profile offer, allows `local/context-editor`, and drives the same page assertions against one awaited kernel turn per line. `AGENT_KERNEL_DIR`, `AGENT_KERNEL_TARGET`, and `WATANE_FAKE_CLAUDE` can use local builds. | several minutes |

CI runs the gate (`factory.yml`) and the four rows above (`mod-tests.yml`). A change to the
prompt (`logic/src/translator.rs`) changes the J1 inputs: the unit test `translator::j1` fails and
prints the fixture as it should read; paste it into `logic/src/j1.rs`.

watane-dev is pinned in `.github/workflows/factory-ci.yml`; `.claude/factory/cloud-setup.sh`
installs it in a cloud session. Unit tests run with no host: storage goes through `logic/src/kv.rs`,
which is an in-memory map under `cfg(test)`. Contract tests run as the caller `page`.
