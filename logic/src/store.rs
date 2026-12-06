//! The store: sole writer of the log, the changes and the folded view, and the check of every
//! agent answer against the closed op set (design/TECHNICAL.md sections 3, 4 step 3 and 9).
//!
//! Keys: `u/<seq>` an utterance, `s/<seq>` its status, `c/<seq>` a change, `f/<id>` a fragment,
//! `r/<id>` a relation, `view` the index of the fold, `head` the counters and the queue.

use std::collections::{BTreeMap, BTreeSet};

use crate::kv;
use crate::model::{
    Cause, Change, Fragment, Head, Index, LogRow, Op, Relation, Snapshot, Status, Utterance,
    Version,
};

/// The longest utterance, in bytes.
pub const MAX_TEXT: usize = 8192;
/// The longest kind or label, in bytes.
pub const MAX_NAME: usize = 64;
/// The longest fragment body, in bytes.
pub const MAX_BODY: usize = 16 * 1024;
/// The most ops in one answer.
pub const MAX_OPS: usize = 64;
/// Below this confidence an answer is not applied (TECHNICAL 4 step 4; asking is E4's).
pub const MIN_CONFIDENCE: f64 = 0.7;

fn read<T: serde::de::DeserializeOwned>(key: &str) -> Option<T> {
    kv::get(key).and_then(|b| serde_json::from_slice(&b).ok())
}

fn write<T: serde::Serialize>(key: &str, value: &T) {
    // Serializing these plain records cannot fail.
    if let Ok(bytes) = serde_json::to_vec(value) {
        kv::put(key, &bytes);
    }
}

pub fn load_head() -> Head {
    read("head").unwrap_or_default()
}

pub fn save_head(head: &Head) {
    write("head", head);
}

pub fn utterance(seq: u64) -> Option<Utterance> {
    read(&format!("u/{seq}"))
}

pub fn status(seq: u64) -> Option<Status> {
    read(&format!("s/{seq}"))
}

/// Appends a line to the log, pending its translation, before anything else happens (F-LOG-1).
/// Returns its number. Writes nothing when the text is refused.
pub fn append(text: &str, at: u64) -> Result<u64, String> {
    if text.trim().is_empty() {
        return Err("empty: say something first".into());
    }
    if text.len() > MAX_TEXT {
        return Err(format!("too_long: at most {MAX_TEXT} bytes"));
    }
    let mut head = load_head();
    head.utt += 1;
    let seq = head.utt;
    write(&format!("u/{seq}"), &Utterance { seq, at, text: text.to_string() });
    set_status(seq, "pending", None);
    save_head(&head);
    Ok(seq)
}

/// Overwrites an utterance's status; the utterance itself never changes (F-LOG-2).
pub fn set_status(utt: u64, state: &str, cause: Option<&str>) {
    let cause = cause.map(|c| clip(c, 400));
    write(&format!("s/{utt}"), &Status { utt, state: state.into(), cause });
}

fn clip(text: &str, max: usize) -> String {
    if text.len() <= max {
        return text.to_string();
    }
    let mut end = max;
    while !text.is_char_boundary(end) {
        end -= 1;
    }
    format!("{}…", &text[..end])
}

/// The fold in memory: the index and every record it names.
#[derive(Clone, Debug, Default)]
pub struct Fold {
    pub index: Index,
    pub fragments: BTreeMap<String, Fragment>,
    pub relations: BTreeMap<String, Relation>,
}

pub fn load_fold() -> Fold {
    let index: Index = read("view").unwrap_or_default();
    let fragments = index
        .fragments
        .iter()
        .filter_map(|id| read::<Fragment>(&format!("f/{id}")).map(|f| (id.clone(), f)))
        .collect();
    let relations = index
        .relations
        .iter()
        .filter_map(|id| read::<Relation>(&format!("r/{id}")).map(|r| (id.clone(), r)))
        .collect();
    Fold { index, fragments, relations }
}

impl Fold {
    /// Folds one change in; returns the fragment and relation ids it wrote.
    pub fn apply(&mut self, change: &Change) -> (Option<String>, Option<String>) {
        self.index.seq = change.seq;
        let utt = change.cause.utt;
        match &change.op {
            Op::Create { id, kind, body, format } => {
                self.index.fragments.push(id.clone());
                self.fragments.insert(
                    id.clone(),
                    Fragment {
                        id: id.clone(),
                        kind: kind.clone(),
                        format: format.clone(),
                        versions: vec![Version { n: 1, body: body.clone(), change: change.seq, utt }],
                        retracted: false,
                    },
                );
                (Some(id.clone()), None)
            }
            Op::Revise { id, body } => {
                if let Some(f) = self.fragments.get_mut(id) {
                    let n = f.versions.len() as u32 + 1;
                    f.versions.push(Version { n, body: body.clone(), change: change.seq, utt });
                }
                (Some(id.clone()), None)
            }
            Op::Retract { id } => {
                if let Some(f) = self.fragments.get_mut(id) {
                    f.retracted = true;
                }
                self.index.focus.retain(|x| x != id);
                (Some(id.clone()), None)
            }
            Op::Relate { id, from, to, label } => {
                self.index.relations.push(id.clone());
                self.relations.insert(
                    id.clone(),
                    Relation {
                        id: id.clone(),
                        from: from.clone(),
                        to: to.clone(),
                        label: label.clone(),
                        change: change.seq,
                        utt,
                    },
                );
                (None, Some(id.clone()))
            }
            Op::Unrelate { id } => {
                self.index.relations.retain(|x| x != id);
                self.relations.remove(id);
                (None, Some(id.clone()))
            }
            Op::Focus { ids } => {
                self.index.focus = ids.clone();
                (None, None)
            }
            // Refused by `check` in this slice; folding them changes nothing.
            Op::Move { .. } | Op::Ask { .. } | Op::Lens { .. } => (None, None),
        }
    }

    fn live(&self, id: &str) -> bool {
        self.fragments.get(id).is_some_and(|f| !f.retracted)
    }
}

/// An agent answer as it arrives (TECHNICAL 4 step 2).
#[derive(Debug)]
pub struct Answer {
    pub ops: Vec<Op>,
    pub confidence: f64,
    pub touched: Vec<String>,
}

/// Reads the one JSON document of an answer. Tolerates whitespace and a Markdown code fence around
/// it, nothing else: text before or after the document makes the answer unreadable.
pub fn parse(text: &str) -> Result<Answer, String> {
    if !text.contains('{') {
        return Err("no JSON document in the answer".into());
    }
    let doc: serde_json::Value =
        serde_json::from_str(unfence(text)).map_err(|e| format!("not one JSON document: {e}"))?;
    let obj = doc.as_object().ok_or("the answer is not a JSON object")?;
    for key in obj.keys() {
        if !matches!(key.as_str(), "ops" | "confidence" | "touched") {
            return Err(format!("unknown field `{key}`"));
        }
    }
    let raw = obj.get("ops").and_then(|v| v.as_array()).ok_or("`ops` is not a list")?;
    if raw.len() > MAX_OPS {
        return Err(format!("more than {MAX_OPS} ops"));
    }
    let mut ops = Vec::with_capacity(raw.len());
    for (i, value) in raw.iter().enumerate() {
        let op: Op = serde_json::from_value(value.clone())
            .map_err(|e| format!("op {}: not an op of the closed set: {e}", i + 1))?;
        ops.push(op);
    }
    let confidence = obj
        .get("confidence")
        .and_then(|v| v.as_f64())
        .ok_or("`confidence` is not a number")?;
    let touched = match obj.get("touched") {
        None | Some(serde_json::Value::Null) => vec![],
        Some(v) => serde_json::from_value(v.clone()).map_err(|_| "`touched` is not a list of ids")?,
    };
    Ok(Answer { ops, confidence, touched })
}

/// The text inside one Markdown code fence (```` ``` ```` or ```` ```json ````), or the trimmed text.
fn unfence(text: &str) -> &str {
    let t = text.trim();
    let Some(rest) = t.strip_prefix("```") else { return t };
    let Some((lang, body)) = rest.split_once('\n') else { return t };
    if !lang.trim().chars().all(|c| c.is_ascii_alphanumeric()) {
        return t;
    }
    body.trim_end().strip_suffix("```").unwrap_or(t)
}

fn name_ok(what: &str, name: &str) -> Result<(), String> {
    if name.trim().is_empty() {
        return Err(format!("empty {what}"));
    }
    if name.len() > MAX_NAME {
        return Err(format!("{what} over {MAX_NAME} bytes"));
    }
    if name.chars().any(char::is_control) {
        return Err(format!("{what} holds a control character"));
    }
    Ok(())
}

fn body_ok(body: &str) -> Result<(), String> {
    if body.trim().is_empty() {
        return Err("empty body".into());
    }
    if body.len() > MAX_BODY {
        return Err(format!("body over {MAX_BODY} bytes"));
    }
    Ok(())
}

fn temp_ok(id: &str, names: &BTreeMap<String, String>) -> Result<(), String> {
    if !id.starts_with('@') || id.len() < 2 || id.len() > MAX_NAME {
        return Err(format!("new id `{id}` is not a temporary name (`@` and a name)"));
    }
    if names.contains_key(id) {
        return Err(format!("temporary name `{id}` used twice"));
    }
    Ok(())
}

/// Checks an answer against the fold and maps its temporary names to new store ids. Returns the
/// ops as they will be stored and the head with the ids it took; writes nothing (TECHNICAL 4
/// step 3: any failure rejects the whole answer).
pub fn check(answer: &Answer, fold: &Fold, head: &Head) -> Result<(Vec<Op>, Head), String> {
    if !(0.0..=1.0).contains(&answer.confidence) {
        return Err(format!("confidence {} is outside 0..1", answer.confidence));
    }
    if answer.confidence < MIN_CONFIDENCE {
        return Err(format!(
            "the agent was unsure (confidence {:.2}); asking is not built yet",
            answer.confidence
        ));
    }
    let mut head = head.clone();
    let mut work = fold.clone();
    // Temporary name to store id, for fragments and relations alike.
    let mut names: BTreeMap<String, String> = BTreeMap::new();
    let mut out = Vec::with_capacity(answer.ops.len());
    let frag = |id: &str, names: &BTreeMap<String, String>, work: &Fold| -> Result<String, String> {
        let real = names.get(id).cloned().unwrap_or_else(|| id.to_string());
        if !work.fragments.contains_key(&real) {
            return Err(format!("no fragment `{id}`"));
        }
        if !work.live(&real) {
            return Err(format!("fragment `{id}` is retracted"));
        }
        Ok(real)
    };
    for (i, op) in answer.ops.iter().enumerate() {
        let at = |e: String| format!("op {} ({}): {e}", i + 1, op.name());
        let stored = match op {
            Op::Create { id, kind, body, format } => {
                temp_ok(id, &names).map_err(at)?;
                name_ok("kind", kind).map_err(at)?;
                body_ok(body).map_err(at)?;
                if format != "text" && format != "mermaid" {
                    return Err(at(format!("format `{format}` is not text or mermaid")));
                }
                head.frag += 1;
                let real = format!("f{}", head.frag);
                names.insert(id.clone(), real.clone());
                Op::Create { id: real, kind: kind.clone(), body: body.clone(), format: format.clone() }
            }
            Op::Revise { id, body } => {
                let real = frag(id, &names, &work).map_err(at)?;
                body_ok(body).map_err(at)?;
                Op::Revise { id: real, body: body.clone() }
            }
            Op::Retract { id } => Op::Retract { id: frag(id, &names, &work).map_err(at)? },
            Op::Relate { id, from, to, label } => {
                temp_ok(id, &names).map_err(at)?;
                name_ok("label", label).map_err(at)?;
                let from = frag(from, &names, &work).map_err(at)?;
                let to = frag(to, &names, &work).map_err(at)?;
                if from == to {
                    return Err(at("a fragment related to itself".into()));
                }
                head.rel += 1;
                let real = format!("r{}", head.rel);
                names.insert(id.clone(), real.clone());
                Op::Relate { id: real, from, to, label: label.clone() }
            }
            Op::Unrelate { id } => {
                let real = names.get(id).cloned().unwrap_or_else(|| id.clone());
                if !work.relations.contains_key(&real) {
                    return Err(at(format!("no relation `{id}`")));
                }
                Op::Unrelate { id: real }
            }
            Op::Focus { ids } => {
                if ids.len() > MAX_OPS {
                    return Err(at(format!("more than {MAX_OPS} ids")));
                }
                let mut real = Vec::with_capacity(ids.len());
                for id in ids {
                    real.push(frag(id, &names, &work).map_err(at)?);
                }
                Op::Focus { ids: real }
            }
            Op::Move { .. } | Op::Ask { .. } | Op::Lens { .. } => {
                return Err(at("not built yet".into()));
            }
        };
        // Fold into the working copy so later ops see earlier ones (seq and cause do not matter).
        work.apply(&Change { seq: 0, cause: Cause { utt: 0 }, op: stored.clone() });
        out.push(stored);
    }
    let mut seen = BTreeSet::new();
    for id in &answer.touched {
        let real = names.get(id).cloned().unwrap_or_else(|| id.clone());
        if !fold.fragments.contains_key(&real) && !names.contains_key(id) {
            return Err(format!("touched: no fragment `{id}`"));
        }
        seen.insert(real);
    }
    // F-FOC-2: an answer that starts something new moves the focus to it.
    let has_focus = out.iter().any(|o| matches!(o, Op::Focus { .. }));
    let last_created = out.iter().rev().find_map(|o| match o {
        Op::Create { id, .. } if work.live(id) => Some(id.clone()),
        _ => None,
    });
    if let (false, Some(id)) = (has_focus, last_created) {
        out.push(Op::Focus { ids: vec![id] });
    }
    Ok((out, head))
}

/// Applies an agent answer for an utterance: checks it, then appends its changes and updates the
/// fold. Returns the number of changes. On an error nothing is written; the caller sets the
/// utterance's status.
pub fn apply(utt: u64, answer: &str) -> Result<usize, String> {
    if utterance(utt).is_none() {
        return Err(format!("no utterance {utt}"));
    }
    let parsed = parse(answer).map_err(|e| {
        // An op outside the closed set breaks a rule; anything else is unreadable.
        if e.starts_with("op ") { e } else { format!("could not read: {e}") }
    })?;
    let mut fold = load_fold();
    let (ops, mut head) = check(&parsed, &fold, &load_head())?;
    let mut frags = BTreeSet::new();
    let mut rels = BTreeSet::new();
    let mut gone = BTreeSet::new();
    for op in ops.iter().cloned() {
        head.change += 1;
        let change = Change { seq: head.change, cause: Cause { utt }, op };
        let unrelated = matches!(&change.op, Op::Unrelate { .. });
        let (f, r) = fold.apply(&change);
        write(&format!("c/{}", change.seq), &change);
        frags.extend(f);
        if let Some(r) = r {
            if unrelated {
                gone.insert(r);
            } else {
                rels.insert(r);
            }
        }
    }
    for id in &frags {
        if let Some(f) = fold.fragments.get(id) {
            write(&format!("f/{id}"), f);
        }
    }
    for id in &rels {
        if let Some(r) = fold.relations.get(id) {
            write(&format!("r/{id}"), r);
        }
    }
    for id in &gone {
        kv::delete(&format!("r/{id}"));
    }
    write("view", &fold.index);
    save_head(&head);
    Ok(ops.len())
}

/// Every change, in order.
pub fn changes(head: &Head) -> Vec<Change> {
    (1..=head.change).filter_map(|seq| read(&format!("c/{seq}"))).collect()
}

/// The whole picture: the log with statuses and change numbers, the changes, the fold.
pub fn snapshot() -> Snapshot {
    let head = load_head();
    let changes = changes(&head);
    let fold = load_fold();
    let mut log = Vec::new();
    let mut pending = false;
    for seq in 1..=head.utt {
        let Some(utterance) = utterance(seq) else { continue };
        let status = status(seq).unwrap_or(Status { utt: seq, state: "pending".into(), cause: None });
        pending |= status.state == "pending";
        let caused = changes.iter().filter(|c| c.cause.utt == seq).map(|c| c.seq).collect();
        log.push(LogRow { utterance, status, changes: caused });
    }
    let fragments =
        fold.index.fragments.iter().filter_map(|id| fold.fragments.get(id).cloned()).collect();
    let relations =
        fold.index.relations.iter().filter_map(|id| fold.relations.get(id).cloned()).collect();
    Snapshot { log, changes, fragments, relations, focus: fold.index.focus.clone(), pending }
}

#[cfg(test)]
mod tests {
    use super::*;

    const J1_FIRST: &str = r#"{"ops":[
      {"op":"create","id":"@p","kind":"project","body":"bike sharing"},
      {"op":"create","id":"@v","kind":"vision","body":"Vision"},
      {"op":"relate","id":"@r1","from":"@v","to":"@p","label":"part-of"},
      {"op":"create","id":"@s","kind":"section","body":"Goal"},
      {"op":"relate","id":"@r2","from":"@s","to":"@v","label":"part-of"},
      {"op":"create","id":"@g","kind":"statement","body":"Anyone unlocks a bike in ten seconds."},
      {"op":"relate","id":"@r3","from":"@g","to":"@s","label":"part-of"},
      {"op":"focus","ids":["@g"]}],"confidence":0.9,"touched":[]}"#;

    fn fresh() {
        kv::reset();
    }

    fn rejected(answer: &str) -> String {
        let before = kv::dump();
        let err = apply(1, answer).expect_err("the answer must be rejected");
        assert_eq!(kv::dump(), before, "a rejected answer writes nothing");
        err
    }

    #[test]
    fn ac1_append_numbers_and_refuses_empty_or_long() {
        fresh();
        assert_eq!(append("New project: bike sharing.", 5), Ok(1));
        let u: Utterance = read("u/1").expect("u/1");
        assert_eq!(u, Utterance { seq: 1, at: 5, text: "New project: bike sharing.".into() });
        assert_eq!(status(1).map(|s| s.state), Some("pending".into()));
        assert_eq!(append("second", 6), Ok(2));
        let before = kv::dump();
        assert!(append("  \n ", 7).unwrap_err().starts_with("empty"));
        assert!(append(&"x".repeat(MAX_TEXT + 1), 7).unwrap_err().starts_with("too_long"));
        assert_eq!(kv::dump(), before);
    }

    #[test]
    fn ac2_an_utterance_is_never_rewritten() {
        fresh();
        append("New project: bike sharing.", 1).expect("append");
        let bytes = kv::get("u/1");
        apply(1, J1_FIRST).expect("apply");
        set_status(1, "translated", None);
        let _ = apply(1, "nonsense");
        set_status(1, "untranslated", Some("x"));
        append("New project: bike sharing.", 2).expect("append again");
        assert_eq!(kv::get("u/1"), bytes);
    }

    #[test]
    fn ac3_changes_cite_the_utterance_and_use_store_ids() {
        fresh();
        append("New project: bike sharing. Vision: anyone unlocks a bike in ten seconds.", 1)
            .expect("append");
        assert_eq!(apply(1, J1_FIRST), Ok(8));
        let c1: Change = read("c/1").expect("c/1");
        assert_eq!(c1.cause, Cause { utt: 1 });
        assert_eq!(
            c1.op,
            Op::Create { id: "f1".into(), kind: "project".into(), body: "bike sharing".into(), format: "text".into() }
        );
        let c3: Change = read("c/3").expect("c/3");
        assert_eq!(
            c3.op,
            Op::Relate { id: "r1".into(), from: "f2".into(), to: "f1".into(), label: "part-of".into() }
        );
        let s = snapshot();
        assert_eq!(s.fragments.len(), 4);
        assert_eq!(s.relations.len(), 3);
        assert_eq!(s.focus, vec!["f4".to_string()]);
        assert_eq!(s.log[0].changes, (1..=8).collect::<Vec<u64>>());
        assert!(s.pending, "the status is the caller's to set");
        // The view is split over keys: no key holds every fragment.
        assert!(kv::get("f/f4").is_some());
        let index: Index = read("view").expect("view");
        assert_eq!(index.fragments, vec!["f1", "f2", "f3", "f4"]);
    }

    #[test]
    fn ac4_rejects_the_whole_answer() {
        fresh();
        append("line", 1).expect("append");
        apply(1, J1_FIRST).expect("apply");
        append("line 2", 2).expect("append");
        let long = "k".repeat(MAX_NAME + 1);
        let body = "b".repeat(MAX_BODY + 1);
        let many = format!(
            r#"{{"ops":[{}],"confidence":0.9}}"#,
            vec![r#"{"op":"focus","ids":["f1"]}"#; MAX_OPS + 1].join(",")
        );
        let cases: Vec<(String, &str)> = vec![
            ("nothing like JSON".into(), "no JSON"),
            (r#"{"ops":[{"op":"teleport","id":"f1"}],"confidence":0.9}"#.into(), "closed set"),
            (r#"{"ops":[{"op":"create","id":"@x","kind":"k","body":"b","colour":"red"}],"confidence":0.9}"#.into(), "closed set"),
            (r#"{"ops":[{"op":"move","ordering":"o","entry":"e"}],"confidence":0.9}"#.into(), "not built"),
            (r#"{"ops":[{"op":"ask","question":"q","proposals":[]}],"confidence":0.9}"#.into(), "not built"),
            (r#"{"ops":[{"op":"lens","id":"@l","stuffed":[],"follow":[],"blocked":[]}],"confidence":0.9}"#.into(), "not built"),
            (r#"{"ops":[{"op":"revise","id":"f99","body":"b"}],"confidence":0.9}"#.into(), "no fragment"),
            (r#"{"ops":[{"op":"relate","id":"@r","from":"@later","to":"f1","label":"x"},{"op":"create","id":"@later","kind":"k","body":"b"}],"confidence":0.9}"#.into(), "no fragment"),
            (r#"{"ops":[{"op":"create","id":"f9","kind":"k","body":"b"}],"confidence":0.9}"#.into(), "temporary name"),
            (r#"{"ops":[{"op":"create","id":"@a","kind":"k","body":"b"},{"op":"create","id":"@a","kind":"k","body":"c"}],"confidence":0.9}"#.into(), "used twice"),
            (r#"{"ops":[{"op":"retract","id":"f4"},{"op":"revise","id":"f4","body":"b"}],"confidence":0.9}"#.into(), "retracted"),
            (r#"{"ops":[{"op":"create","id":"@a","kind":" ","body":"b"}],"confidence":0.9}"#.into(), "empty kind"),
            (r#"{"ops":[{"op":"relate","id":"@r","from":"f1","to":"f2","label":""}],"confidence":0.9}"#.into(), "empty label"),
            (format!(r#"{{"ops":[{{"op":"create","id":"@a","kind":"{long}","body":"b"}}],"confidence":0.9}}"#), "over 64"),
            (format!(r#"{{"ops":[{{"op":"relate","id":"@r","from":"f1","to":"f2","label":"{long}"}}],"confidence":0.9}}"#), "over 64"),
            (format!(r#"{{"ops":[{{"op":"create","id":"@a","kind":"k","body":"{body}"}}],"confidence":0.9}}"#), "body over"),
            (many, "more than 64"),
            (r#"{"ops":[],"confidence":1.5}"#.into(), "outside 0..1"),
            (r#"{"ops":[],"confidence":0.4}"#.into(), "unsure"),
            (r#"{"ops":[],"confidence":0.9,"touched":["f42"]}"#.into(), "touched"),
        ];
        for (answer, want) in cases {
            let err = rejected(&answer);
            assert!(err.contains(want), "{answer:.80}: got `{err}`, want `{want}`");
        }
        // A retracted fragment stays out of reach in later answers too.
        apply(2, r#"{"ops":[{"op":"retract","id":"f3"}],"confidence":0.9}"#).expect("retract");
        let err = rejected(r#"{"ops":[{"op":"relate","id":"@r","from":"f1","to":"f3","label":"x"}],"confidence":0.9}"#);
        assert!(err.contains("retracted"), "{err}");
    }

    #[test]
    fn ac5_new_fragments_take_the_focus_when_the_answer_names_none() {
        fresh();
        append("line", 1).expect("append");
        apply(
            1,
            r#"{"ops":[{"op":"create","id":"@a","kind":"project","body":"garden"},{"op":"create","id":"@b","kind":"vision","body":"Vision"}],"confidence":0.8}"#,
        )
        .expect("apply");
        let c3: Change = read("c/3").expect("the focus change");
        assert_eq!(c3, Change { seq: 3, cause: Cause { utt: 1 }, op: Op::Focus { ids: vec!["f2".into()] } });
        assert_eq!(snapshot().focus, vec!["f2".to_string()]);
    }

    #[test]
    fn ac6_revise_retract_and_unrelate() {
        fresh();
        append("line", 1).expect("append");
        apply(1, J1_FIRST).expect("apply");
        append("make it thirty", 2).expect("append");
        apply(
            2,
            r#"{"ops":[{"op":"revise","id":"f4","body":"Anyone unlocks a bike in thirty seconds."},{"op":"unrelate","id":"r1"},{"op":"retract","id":"f2"}],"confidence":0.9}"#,
        )
        .expect("apply");
        let s = snapshot();
        let f4 = s.fragments.iter().find(|f| f.id == "f4").expect("f4");
        assert_eq!(f4.versions.len(), 2);
        assert_eq!(f4.versions[0].body, "Anyone unlocks a bike in ten seconds.");
        assert_eq!((f4.versions[1].n, f4.versions[1].utt), (2, 2));
        assert!(s.fragments.iter().find(|f| f.id == "f2").expect("f2").retracted);
        assert!(s.relations.iter().all(|r| r.id != "r1"));
        assert!(kv::get("r/r1").is_none());
        assert_eq!(s.log[1].changes, vec![9, 10, 11]);
    }

    #[test]
    fn parse_tolerates_a_code_fence() {
        let a = parse("```json\n{\"ops\":[],\"confidence\":1}\n```").expect("parse");
        assert!(a.ops.is_empty());
        assert!(parse(r#"{"ops":[],"confidence":1,"extra":2}"#).is_err());
    }

    #[test]
    fn parse_refuses_text_around_the_document() {
        assert!(parse("{\"ops\":[],\"confidence\":0.9} trailing").is_err());
        assert!(parse("Here it is: {\"ops\":[],\"confidence\":0.9}").is_err());
        assert!(parse("{\"ops\":[],\"confidence\":1} {\"ops\":[],\"confidence\":1}").is_err());
        assert!(parse("```json\n{\"ops\":[],\"confidence\":1}\n``` and more").is_err());
    }
}

#[cfg(test)]
mod replay_fixture {
    use super::*;
    use serde_json::{json, Value};

    fn page_view(s: Snapshot) -> Value {
        json!({
            "log": s.log.iter().map(|r| json!({
                "seq": r.utterance.seq, "text": r.utterance.text, "state": r.status.state,
                "cause": r.status.cause, "changes": r.changes,
            })).collect::<Vec<_>>(),
            "changes": s.changes.iter().map(|c| json!({
                "seq": c.seq, "utt": c.cause.utt, "op": serde_json::to_string(&c.op).unwrap(),
            })).collect::<Vec<_>>(),
            "fragments": s.fragments.iter().map(|f| json!({
                "id": f.id, "kind": f.kind, "format": f.format, "body": f.body(),
                "versions": f.versions, "retracted": f.retracted,
            })).collect::<Vec<_>>(),
            "relations": s.relations,
            "focus": s.focus,
            "pending": s.pending,
        })
    }

    #[test]
    fn ac3_page_replay_fixture_matches_store_after_each_utterance() {
        kv::reset();
        let j1: Value = serde_json::from_str(crate::j1::FIXTURE).unwrap();
        let mut views = Vec::new();
        views.push(page_view(snapshot()));
        for turn in j1["turns"].as_array().unwrap() {
            let seq = append(turn["line"].as_str().unwrap(), 0).unwrap();
            apply(seq, &turn["answer"].to_string()).unwrap();
            set_status(seq, "translated", None);
            views.push(page_view(snapshot()));
        }
        // A fourth turn exercises relation removal, retraction of the focused fragment,
        // and a Mermaid body in the same store-generated fixture.
        let seq = append("The map relation is wrong. Retire the map statement; add a flow diagram.", 0).unwrap();
        apply(seq, r#"{"confidence":0.9,"touched":["f7"],"ops":[{"op":"unrelate","id":"r7"},{"op":"retract","id":"f4"},{"op":"retract","id":"f7"},{"op":"create","id":"@flow","kind":"diagram","body":"flowchart LR; A-->B","format":"mermaid"}]}"#).unwrap();
        set_status(seq, "translated", None);
        views.push(page_view(snapshot()));
        let actual = json!({ "views": views });
        let expected: Value = serde_json::from_str(crate::replay_fixture::EXPECTED).unwrap();
        if actual != expected { panic!("REPLAY_FIXTURE_DRIFT:{}", actual); }
    }
}
