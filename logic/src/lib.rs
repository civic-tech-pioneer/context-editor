//! The context editor's logic part: the `api` the page calls (design/TECHNICAL.md 2, 7, 9).
wit_bindgen::generate!({ path: "../wit", world: "context-editor-mod", generate_all });

#[cfg(test)]
mod j1;
mod kv;
mod lens;
mod model;
#[cfg(test)]
mod replay_fixture;
mod store;
mod translator;

use exports::mods::context_editor::api::{self as wit, Guest};
use mods::agent::sessions;
use std::{future::{Future, poll_fn}, task::Poll};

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
    watane::host::caller::who().unwrap_or_default()
}
#[cfg(test)]
thread_local! {
    /// The caller a unit test runs as; `page` unless a test says otherwise.
    static CALLER: std::cell::RefCell<String> = std::cell::RefCell::new("page".into());
}
#[cfg(test)]
fn caller() -> String {
    CALLER.with(|c| c.borrow().clone())
}

fn now() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

impl Guest for Mod {
    async fn submit(text: String) -> Result<u64, String> {
        guard(&caller())?;
        let seq = store::append(&text, now())?;
        // Make the line and its pending state visible while the agent is awaited.
        kv::commit()?;
        translate(seq).await;
        Ok(seq)
    }

    async fn retry(seq: u64) -> Result<bool, String> {
        guard(&caller())?;
        store::retry(seq)?;
        kv::commit()?;
        translate(seq).await;
        Ok(true)
    }

    async fn recover() -> Result<bool, String> {
        guard(&caller())?;
        Ok(store::recover_pending())
    }

    async fn view() -> Result<wit::Snapshot, String> {
        guard(&caller())?;
        Ok(to_wit(store::snapshot()))
    }

    async fn resolve(lens: String) -> Result<Vec<wit::Mark>, String> {
        guard(&caller())?;
        let fold = store::load_fold();
        let chosen = fold.lenses.get(&lens).filter(|l| !l.removed).ok_or("no_lens: lens is missing or removed")?;
        Ok(lens::marks(&fold, chosen).into_iter().map(|(id, status)| wit::Mark { id, status: status.into() }).collect())
    }

    async fn compile(lens: String) -> Result<String, String> {
        guard(&caller())?;
        let fold = store::load_fold();
        if let Some(chosen) = fold.lenses.get(&lens).filter(|l| !l.removed) {
            return Ok(lens::compile(&fold, chosen));
        }
        if fold.fragments.get(&lens).is_some_and(|f| !f.retracted && lens::is_document(&f.kind)) {
            return Ok(lens::compile_document(&fold, &lens));
        }
        Err("no_lens: lens is missing or removed".into())
    }
}

export!(Mod);

/// One awaited C5 turn. The page serializes calls, so each prompt sees its predecessor's fold.
async fn translate(utt: u64) {
    let Some(line) = store::utterance(utt) else { return };
    let recent: Vec<(u64, String)> = (utt.saturating_sub(translator::RECENT as u64)..utt)
        .filter_map(store::utterance)
        .map(|u| (u.seq, u.text))
        .collect();
    let question = store::open_question().filter(|q| q.0 != utt);
    let prompt = translator::prompt(&store::snapshot(), &recent, question.as_ref(), utt, &line.text);
    let tries = store::status(utt).map_or(0, |s| s.tries);
    let key = translator::key(utt, tries);
    // The real kernel registers a client on profile lookup. Its console can then pin
    // this mod's profile for the person, even when the first turn was refused.
    let _ = sessions::profiles().await;
    let mut role = Box::pin(sessions::role_turn(key, translator::PROFILE.into(), prompt));
    let mut cancelled = Box::pin(watane::host::caller::on_cancel());
    let result = poll_fn(|cx| {
        if let Poll::Ready(answer) = role.as_mut().poll(cx) {
            return Poll::Ready(answer);
        }
        if cancelled.as_mut().poll(cx).is_ready() {
            return Poll::Ready(Err(sessions::RoleError::Failed("cancelled: the page left".into())));
        }
        Poll::Pending
    }).await;
    drop(role);
    // A recovered or retried attempt supersedes this one when the newer status
    // is visible. The host also rejects a concurrent write to s/<seq> if the
    // status changes after this read; the check and writes share a transaction.
    if !store::current_attempt(utt, tries) { return; }
    match result {
        Ok(answer) => match store::apply(utt, &answer.answer) {
            Ok(_) => {}
            Err(e) if e.starts_with("could not read: ") => store::set_status(
                utt, "untranslated", Some("The answer could not be read. Try again."),
            ),
            Err(_) => store::set_status(
                utt, "untranslated", Some("The answer contained a change this editor cannot use. Try again."),
            ),
        },
        Err(error) => store::set_status(utt, "untranslated", Some(&role_cause(&error))),
    }
}

fn role_cause(error: &sessions::RoleError) -> String {
    match error {
        sessions::RoleError::NotAllowed(_) => "This editor needs an allowed agent profile. Open the agent console to allow one.".into(),
        sessions::RoleError::Refused(_) => "The agent could not take this request. Try again.".into(),
        sessions::RoleError::Unavailable(_) => "The agent is unavailable right now. Try again.".into(),
        sessions::RoleError::Failed(why) if why.starts_with("cancelled:") => "This translation stopped when the page closed. Try again.".into(),
        sessions::RoleError::Failed(_) => "The agent stopped before it could finish. Try again.".into(),
        sessions::RoleError::Unreadable(_) => "The answer could not be read. Try again.".into(),
    }
}

fn to_wit(s: model::Snapshot) -> wit::Snapshot {
    wit::Snapshot {
        log: s
            .log
            .into_iter()
            .map(|row| wit::Utterance {
                seq: row.utterance.seq,
                text: row.utterance.text,
                state: row.status.state,
                cause: row.status.cause,
                changes: row.changes,
                touched: row.status.touched,
                answered_by: row.status.answered,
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
        lenses: s.lenses.into_iter().map(|l| wit::Lens {
            id: l.id, policy: l.policy.and_then(|p| serde_json::to_string(&p).ok()), versions: l.versions.into_iter().map(|v| wit::LensVersion {
                n: v.n, stuffed: v.stuffed, follow: v.follow, blocked: v.blocked, change: v.change, utt: v.utt,
            }).collect(), removed: l.removed,
        }).collect(),
        preset: s.preset,
        focus: s.focus,
        pending: s.pending,
        question: s.question,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ready<T>(future: impl std::future::Future<Output = T>) -> T {
        use std::future::Future;
        let mut future = std::pin::pin!(future);
        let mut cx = std::task::Context::from_waker(std::task::Waker::noop());
        match Future::poll(future.as_mut(), &mut cx) {
            std::task::Poll::Ready(value) => value,
            std::task::Poll::Pending => panic!("a guarded call should return immediately"),
        }
    }

    #[test]
    fn ac8_only_the_page_may_call() {
        assert!(guard("page").is_ok());
        for who in ["agent:claude", "mod:other", "host", ""] {
            assert!(guard(who).unwrap_err().starts_with("not_page"), "{who}");
        }
    }

    #[test]
    fn f_trn_6_failures_use_person_facing_causes() {
        assert_eq!(role_cause(&sessions::RoleError::Failed("turn stopped: Stopped { limit: \"model-steps\" }".into())),
            "The agent stopped before it could finish. Try again.");
        assert_eq!(role_cause(&sessions::RoleError::Failed("failed".into())),
            "The agent stopped before it could finish. Try again.");
        assert_eq!(role_cause(&sessions::RoleError::Failed("cancelled: the page left".into())),
            "This translation stopped when the page closed. Try again.");
    }

    // #13: every export, `resolve` and `compile` included, refuses a caller other than `page`.
    // watane-dev's contract steps cannot name a caller, so this calls the real exports here.
    #[test]
    fn every_export_refuses_a_caller_other_than_page() {
        kv::reset();
        store::apply(store::append("Bikes.", 0).unwrap(), r#"{"confidence":1,"touched":[],"ops":[{"op":"create","id":"@a","kind":"statement","body":"A","format":"text"},{"op":"lens","id":"@l","stuffed":["@a"],"follow":[],"blocked":[]}]}"#).unwrap();
        assert!(ready(<Mod as Guest>::resolve("l1".into())).is_ok());
        assert!(ready(<Mod as Guest>::compile("l1".into())).is_ok());
        for who in ["agent:claude", "mod:other"] {
            CALLER.with(|c| *c.borrow_mut() = who.into());
            let refused = |r: Result<String, String>| assert!(r.unwrap_err().starts_with("not_page"), "{who}");
            refused(ready(<Mod as Guest>::resolve("l1".into())).map(|_| String::new()));
            refused(ready(<Mod as Guest>::compile("l1".into())));
            refused(ready(<Mod as Guest>::view()).map(|_| String::new()));
            refused(ready(<Mod as Guest>::submit("Hi.".into())).map(|_| String::new()));
            refused(ready(<Mod as Guest>::retry(1)).map(|_| String::new()));
            refused(ready(<Mod as Guest>::recover()).map(|_| String::new()));
        }
        CALLER.with(|c| *c.borrow_mut() = "page".into());
    }
}
