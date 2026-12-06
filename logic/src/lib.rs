//! The context editor's logic part: the `api` the page calls (design/TECHNICAL.md 2, 7, 9).
wit_bindgen::generate!({ path: "../wit", world: "context-editor-mod", generate_all });

mod kv;
mod model;
mod store;

use exports::mods::context_editor::api::{self as wit, Guest};

struct Mod;

/// Only the person's own page may speak or read (TECHNICAL 9).
fn guard(who: &str) -> Result<(), String> {
    if who == "page" {
        Ok(())
    } else {
        Err("not_page: only the context editor's own page may call it".into())
    }
}

#[cfg(not(test))]
fn caller() -> String {
    watane::host::caller::who()
}
#[cfg(test)]
fn caller() -> String {
    "page".into()
}

fn now() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

impl Guest for Mod {
    fn submit(text: String) -> Result<u64, String> {
        guard(&caller())?;
        store::append(&text, now())
    }

    fn settle() -> Result<bool, String> {
        guard(&caller())?;
        Ok(false)
    }

    fn view() -> Result<wit::Snapshot, String> {
        guard(&caller())?;
        Ok(to_wit(store::snapshot()))
    }
}

export!(Mod);

fn to_wit(s: model::Snapshot) -> wit::Snapshot {
    wit::Snapshot {
        log: s
            .log
            .into_iter()
            .map(|row| wit::Utterance {
                seq: row.utterance.seq,
                at: row.utterance.at,
                text: row.utterance.text,
                state: row.status.state,
                cause: row.status.cause,
                changes: row.changes,
            })
            .collect(),
        changes: s
            .changes
            .into_iter()
            .map(|c| wit::Change {
                seq: c.seq,
                utt: c.cause.utt,
                op: serde_json::to_string(&c.op).unwrap_or_default(),
            })
            .collect(),
        fragments: s
            .fragments
            .into_iter()
            .map(|f| wit::Fragment {
                body: f.body().to_string(),
                id: f.id,
                kind: f.kind,
                format: f.format,
                versions: f
                    .versions
                    .into_iter()
                    .map(|v| wit::Version { n: v.n, body: v.body, change: v.change, utt: v.utt })
                    .collect(),
                retracted: f.retracted,
            })
            .collect(),
        relations: s
            .relations
            .into_iter()
            .map(|r| wit::Relation {
                id: r.id,
                from: r.from,
                to: r.to,
                label: r.label,
                change: r.change,
                utt: r.utt,
            })
            .collect(),
        focus: s.focus,
        pending: s.pending,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ac8_only_the_page_may_call() {
        assert!(guard("page").is_ok());
        for who in ["agent:claude", "mod:other", "host", ""] {
            assert!(guard(who).unwrap_err().starts_with("not_page"), "{who}");
        }
    }
}
