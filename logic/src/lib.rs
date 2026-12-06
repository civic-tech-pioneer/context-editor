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
use translator::Outcome;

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
    fn submit(text: String) -> Result<u64, String> {
        guard(&caller())?;
        let seq = store::append(&text, now())?;
        let mut head = store::load_head();
        head.queue.push(seq);
        store::save_head(&head);
        start_next();
        Ok(seq)
    }

    fn settle() -> Result<bool, String> {
        guard(&caller())?;
        let ended = finish_turn();
        let started = start_next();
        Ok(ended || started)
    }

    fn retry(seq: u64) -> Result<bool, String> {
        guard(&caller())?;
        store::retry(seq)?;
        let mut head = store::load_head();
        head.queue.push(seq);
        store::save_head(&head);
        start_next();
        Ok(true)
    }

    fn view() -> Result<wit::Snapshot, String> {
        guard(&caller())?;
        Ok(to_wit(store::snapshot()))
    }

    fn resolve(lens: String) -> Result<Vec<wit::Mark>, String> {
        guard(&caller())?;
        let fold = store::load_fold();
        let chosen = fold.lenses.get(&lens).filter(|l| !l.removed).ok_or("no_lens: lens is missing or removed")?;
        Ok(lens::marks(&fold, chosen).into_iter().map(|(id, status)| wit::Mark { id, status: status.into() }).collect())
    }

    fn compile(lens: String) -> Result<String, String> {
        guard(&caller())?;
        let fold = store::load_fold();
        let chosen = fold.lenses.get(&lens).filter(|l| !l.removed).ok_or("no_lens: lens is missing or removed")?;
        Ok(lens::compile(&fold, chosen))
    }
}

export!(Mod);

/// Starts the turn of the oldest queued utterance when none runs (TECHNICAL 4). An utterance
/// whose turn cannot start is marked untranslated and the next one tries. Returns whether
/// anything changed. Never waits for the turn.
fn start_next() -> bool {
    let mut changed = false;
    loop {
        let mut head = store::load_head();
        if head.turn.is_some() || head.queue.is_empty() {
            return changed;
        }
        let utt = head.queue.remove(0);
        changed = true;
        let Some(line) = store::utterance(utt) else {
            store::save_head(&head);
            continue;
        };
        let recent: Vec<(u64, String)> = (utt.saturating_sub(translator::RECENT as u64)..utt)
            .filter_map(store::utterance)
            .map(|u| (u.seq, u.text))
            .collect();
        let question = store::open_question().filter(|q| q.0 != utt);
        let prompt = translator::prompt(&store::snapshot(), &recent, question.as_ref(), utt, &line.text);
        let input = translator::input(&prompt);
        let tries = store::status(utt).map_or(0, |s| s.tries);
        let key = translator::key(utt, tries);
        let started = match head.session.clone() {
            None => sessions::start(&key, translator::PROFILE, "{}", &input).map(|s| (s, 1)),
            Some(s) => sessions::say(&s, &key, &input).map(|n| (s, n)),
        };
        match started {
            Ok((session, from)) => {
                head.session = Some(session);
                head.turn = Some(model::Turn { utt, from });
                store::save_head(&head);
                return true;
            }
            Err(e) => {
                store::set_status(utt, "untranslated", Some(&refusal(&e)));
                store::save_head(&head);
            }
        }
    }
}

/// The cause of a `start` or `say` that failed, in the person's words (FUNCTIONAL 3).
fn refusal(e: &sessions::Error) -> String {
    match e {
        sessions::Error::Refused(why) => {
            let reasons: Vec<String> =
                why.iter().map(|r| format!("{} ({})", r.reason, r.field)).collect();
            format!("no agent allowed: {}", reasons.join("; "))
        }
        other => {
            let name = format!("{other:?}");
            format!("the agent layer refused: {}", name.trim_start_matches("Error::"))
        }
    }
}

/// Reads the running turn; once it ended, applies its answer or marks the cause. Returns whether
/// the turn ended.
fn finish_turn() -> bool {
    let head = store::load_head();
    let (Some(turn), Some(session)) = (head.turn.clone(), head.session.clone()) else {
        return false;
    };
    let outcome = match read_turn(&session, turn.from) {
        Ok(entries) => translator::outcome(&entries, turn.from),
        Err(e) => {
            let name = format!("{e:?}");
            let cause = format!("the agent layer lost the turn: {}", name.trim_start_matches("Error::"));
            store::set_status(turn.utt, "untranslated", Some(&cause));
            let mut head = store::load_head();
            head.turn = None;
            head.session = None;
            store::save_head(&head);
            return true;
        }
    };
    match outcome {
        Outcome::Running => return false,
        // `apply` sets the status itself: translated, or asked.
        Outcome::Answered(text) => match store::apply(turn.utt, &text) {
            Ok(_) => {}
            Err(e) if e.starts_with("could not read: ") => store::set_status(
                turn.utt,
                "untranslated",
                Some(&format!("the answer could not be read: {}", &e["could not read: ".len()..])),
            ),
            Err(e) => store::set_status(
                turn.utt,
                "untranslated",
                Some(&format!("the answer broke a rule: {e}")),
            ),
        },
        Outcome::Failed(cause) => store::set_status(turn.utt, "untranslated", Some(&cause)),
    }
    // `apply` moved the counters on: read the head again before clearing the turn.
    let mut head = store::load_head();
    head.turn = None;
    store::save_head(&head);
    true
}

/// Every entry of the session from `from` on, page by page.
fn read_turn(session: &str, from: u64) -> Result<Vec<String>, sessions::Error> {
    let mut after = from.saturating_sub(1);
    let mut all = Vec::new();
    loop {
        let page = sessions::read(session, after, None, 256)?;
        let last_i = page
            .entries
            .iter()
            .filter_map(|e| serde_json::from_str::<serde_json::Value>(e).ok()?["i"].as_u64())
            .max();
        all.extend(page.entries);
        match last_i {
            Some(i) if i > after && i < page.last => after = i,
            _ => return Ok(all),
        }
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
            id: l.id, versions: l.versions.into_iter().map(|v| wit::LensVersion {
                n: v.n, stuffed: v.stuffed, follow: v.follow, blocked: v.blocked, change: v.change, utt: v.utt,
            }).collect(), removed: l.removed,
        }).collect(),
        focus: s.focus,
        pending: s.pending,
        question: s.question,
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

    // #13: every export, `resolve` and `compile` included, refuses a caller other than `page`.
    // watane-dev's contract steps cannot name a caller, so this calls the real exports here.
    #[test]
    fn every_export_refuses_a_caller_other_than_page() {
        kv::reset();
        store::apply(store::append("Bikes.", 0).unwrap(), r#"{"confidence":1,"touched":[],"ops":[{"op":"create","id":"@a","kind":"statement","body":"A","format":"text"},{"op":"lens","id":"@l","stuffed":["@a"],"follow":[],"blocked":[]}]}"#).unwrap();
        assert!(<Mod as Guest>::resolve("l1".into()).is_ok());
        assert!(<Mod as Guest>::compile("l1".into()).is_ok());
        for who in ["agent:claude", "mod:other"] {
            CALLER.with(|c| *c.borrow_mut() = who.into());
            let refused = |r: Result<String, String>| assert!(r.unwrap_err().starts_with("not_page"), "{who}");
            refused(<Mod as Guest>::resolve("l1".into()).map(|_| String::new()));
            refused(<Mod as Guest>::compile("l1".into()));
            refused(<Mod as Guest>::view().map(|_| String::new()));
            refused(<Mod as Guest>::submit("Hi.".into()).map(|_| String::new()));
            refused(<Mod as Guest>::settle().map(|_| String::new()));
            refused(<Mod as Guest>::retry(1).map(|_| String::new()));
        }
        CALLER.with(|c| *c.borrow_mut() = "page".into());
    }
}
