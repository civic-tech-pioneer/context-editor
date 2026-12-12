//! The store: sole writer of the log, the changes and the folded view, and the check of every
//! agent answer against the closed op set (design/TECHNICAL.md sections 3, 4 step 3 and 9).
//!
//! Keys: `u/<seq>` an utterance, `s/<seq>` its status, `c/<seq>` a change, `f/<id>` a fragment,
//! `r/<id>` a relation, `view` the index of the fold, `head` the counters and the queue.

use std::collections::{BTreeMap, BTreeSet};

use crate::kv;
use crate::model::{
    Cause, Change, Fragment, Head, Index, Lens, LensVersion, LogRow, Op, OrderMove, Relation, Snapshot,
    Status, Utterance, Version,
};

/// The longest utterance, in bytes.
pub const MAX_TEXT: usize = 8192;
/// The longest kind or label, in bytes.
pub const MAX_NAME: usize = 64;
/// The longest fragment body, in bytes.
pub const MAX_BODY: usize = 16 * 1024;
/// The most ops in one answer.
pub const MAX_OPS: usize = 64;
/// Below this confidence an answer is not applied: its ops become proposals (TECHNICAL 4 step 4).
pub const MIN_CONFIDENCE: f64 = 0.7;
/// The longest question, in bytes.
pub const MAX_QUESTION: usize = 1024;
/// The question of an answer whose confidence was too low to apply it.
pub const UNSURE_QUESTION: &str = "Did I read this right?";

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

/// Overwrites an utterance's state and cause, keeping what else its status holds; the utterance
/// itself never changes (F-LOG-2).
pub fn set_status(utt: u64, state: &str, cause: Option<&str>) {
    let mut s = status(utt).unwrap_or_default();
    s.utt = utt;
    s.state = state.into();
    s.cause = cause.map(|c| clip(c, 400));
    write(&format!("s/{utt}"), &s);
}

/// Starts a new attempt. A pending attempt may have lost its caller after its
/// initial commit, so retry fences that attempt with a new generation (F-TRN-6).
pub fn retry(seq: u64) -> Result<(), String> {
    if utterance(seq).is_none() {
        return Err(format!("no_utterance: there is no line {seq}"));
    }
    let mut s = status(seq).unwrap_or_default();
    if s.state != "untranslated" && s.state != "pending" {
        return Err(format!(
            "not_untranslated: line {seq} is {}; only an unfinished line can be retried",
            s.state
        ));
    }
    s.utt = seq;
    s.state = "pending".into();
    s.cause = None;
    s.tries += 1;
    write(&format!("s/{seq}"), &s);
    Ok(())
}

/// A fresh page has no claim on turns started by the previous page. Invalidate
/// each attempt before making its row retriable; an old answer cannot apply.
pub fn recover_pending() -> bool {
    let mut changed = false;
    for seq in 1..=load_head().utt {
        let Some(mut s) = status(seq) else { continue };
        if s.state != "pending" { continue; }
        s.state = "untranslated".into();
        s.cause = Some("This translation stopped before it could finish. Try again.".into());
        s.tries += 1;
        write(&format!("s/{seq}"), &s);
        changed = true;
    }
    changed
}

pub fn current_attempt(seq: u64, tries: u32) -> bool {
    status(seq).is_some_and(|s| s.state == "pending" && s.tries == tries)
}

/// The open question: the utterance that asked, its question and its proposals (TECHNICAL 4 step 5).
pub fn open_question() -> Option<(u64, String, Vec<serde_json::Value>)> {
    let head = load_head();
    let utt = head.ask?;
    (1..=head.change).rev().find_map(|seq| match read::<Change>(&format!("c/{seq}")) {
        Some(Change { cause, op: Op::Ask { question, proposals }, .. }) if cause.utt == utt => {
            Some((utt, question, proposals))
        }
        _ => None,
    })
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
    pub lenses: BTreeMap<String, Lens>,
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
    let lenses = index.lenses.iter().filter_map(|id| read::<Lens>(&format!("l/{id}")).map(|l| (id.clone(), l))).collect();
    Fold { index, fragments, relations, lenses }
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
            Op::Lens { id, stuffed, follow, blocked } => {
                let version = LensVersion { n: self.lenses.get(id).map_or(1, |l| l.versions.len() as u32 + 1), stuffed: stuffed.clone(), follow: follow.clone(), blocked: blocked.clone(), change: change.seq, utt };
                let removed = stuffed.is_empty() && follow.is_empty() && blocked.is_empty();
                if let Some(l) = self.lenses.get_mut(id) {
                    l.versions.push(version);
                    l.removed = removed;
                } else {
                    self.index.lenses.push(id.clone());
                    self.lenses.insert(id.clone(), Lens { id: id.clone(), versions: vec![version], removed, policy: None, ordering: vec![] });
                }
                (None, None)
            }
            Op::Move { ordering, entry, after } => {
                if let Some(l) = self.lenses.get_mut(ordering) {
                    l.ordering.retain(|m| &m.entry != entry);
                    l.ordering.push(OrderMove { entry: entry.clone(), after: after.clone() });
                } else {
                    let order = self.index.document_order.entry(ordering.clone()).or_default();
                    order.retain(|m| &m.entry != entry);
                    order.push(OrderMove { entry: entry.clone(), after: after.clone() });
                }
                (None, None)
            }
            Op::Policy { lens, policy } => {
                if let Some(l) = self.lenses.get_mut(lens) { l.policy = policy.clone(); }
                (None, None)
            }
            Op::Preset { name } => { self.index.preset = name.clone(); (None, None) }
            Op::Ask { .. } => (None, None),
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

/// A checked answer: the ops as they will be stored, the head with the ids they took, and the
/// existing fragments the answer says the line is about.
#[derive(Debug)]
pub struct Checked {
    pub ops: Vec<Op>,
    pub head: Head,
    pub touched: Vec<String>,
}

/// Checks an answer against the fold and maps its temporary names to new store ids; writes nothing
/// (TECHNICAL 4 step 3: any failure rejects the whole answer). An answer that asks, or one below
/// `MIN_CONFIDENCE`, becomes one `ask` change whose proposals are checked but not applied (step 4).
pub fn check(answer: &Answer, fold: &Fold, head: &Head) -> Result<Checked, String> {
    if !(0.0..=1.0).contains(&answer.confidence) {
        return Err(format!("confidence {} is outside 0..1", answer.confidence));
    }
    let mut touched = Vec::new();
    for id in &answer.touched {
        // Only existing fragments (TECHNICAL 4 step 2): not a name this answer creates.
        if !fold.fragments.contains_key(id) {
            return Err(format!("touched: no fragment `{id}`"));
        }
        if !touched.contains(id) {
            touched.push(id.clone());
        }
    }
    let asking = answer.ops.iter().any(|o| matches!(o, Op::Ask { .. }));
    if asking || answer.confidence < MIN_CONFIDENCE {
        let ask = if asking {
            match answer.ops.as_slice() {
                [Op::Ask { question, proposals }] => ask(question, proposals, fold, head),
                _ => Err("an answer that asks holds no other op".into()),
            }
            .map_err(|e| format!("op 1 (ask): {e}"))?
        } else if answer.ops.is_empty() {
            return Err(format!(
                "the agent was unsure (confidence {:.2}) and proposed nothing",
                answer.confidence
            ));
        } else {
            let proposals: Vec<serde_json::Value> =
                answer.ops.iter().filter_map(|o| serde_json::to_value(o).ok()).collect();
            ask(UNSURE_QUESTION, &proposals, fold, head)?
        };
        return Ok(Checked { ops: vec![ask], head: head.clone(), touched });
    }
    let (mut out, head, work, _) = check_ops(&answer.ops, fold, head)?;
    // F-FOC-2: an answer that starts something new moves the focus to it. F-FOC-3: one that only
    // concerns fragments outside the focus moves the focus to them.
    let has_focus = out.iter().any(|o| matches!(o, Op::Focus { .. }));
    let last_created = out.iter().rev().find_map(|o| match o {
        Op::Create { id, .. } if work.live(id) => Some(id.clone()),
        _ => None,
    });
    if !has_focus {
        if let Some(id) = last_created {
            out.push(Op::Focus { ids: vec![id] });
        } else {
            let about: Vec<String> = touched.iter().filter(|id| work.live(id)).cloned().collect();
            if !about.is_empty() && about != work.index.focus {
                out.push(Op::Focus { ids: about });
            }
        }
    }
    Ok(Checked { ops: out, head, touched })
}

/// One `ask` op as it is stored: the question and its proposals, each checked against the fold as
/// if applied in order, and kept as written (existing ids and temporary names).
fn ask(question: &str, proposals: &[serde_json::Value], fold: &Fold, head: &Head) -> Result<Op, String> {
    if question.trim().is_empty() {
        return Err("empty question".into());
    }
    if question.len() > MAX_QUESTION {
        return Err(format!("question over {MAX_QUESTION} bytes"));
    }
    if proposals.is_empty() {
        return Err("an ask proposes at least one change".into());
    }
    if proposals.len() > MAX_OPS {
        return Err(format!("more than {MAX_OPS} proposals"));
    }
    let mut ops = Vec::with_capacity(proposals.len());
    for (i, value) in proposals.iter().enumerate() {
        let op: Op = serde_json::from_value(value.clone())
            .map_err(|e| format!("proposal {}: not an op of the closed set: {e}", i + 1))?;
        if matches!(op, Op::Ask { .. }) {
            return Err(format!("proposal {}: a question inside a question", i + 1));
        }
        ops.push(op);
    }
    check_ops(&ops, fold, head).map_err(|e| format!("proposal {e}"))?;
    let proposals = ops.iter().filter_map(|o| serde_json::to_value(o).ok()).collect();
    Ok(Op::Ask { question: question.to_string(), proposals })
}

type Names = BTreeMap<String, String>;

/// Checks ops in order against a working copy of the fold, mapping temporary names to store ids.
fn check_ops(ops: &[Op], fold: &Fold, head: &Head) -> Result<(Vec<Op>, Head, Fold, Names), String> {
    let mut head = head.clone();
    let mut work = fold.clone();
    // Temporary name to store id, for fragments and relations alike.
    let mut names: BTreeMap<String, String> = BTreeMap::new();
    let mut out = Vec::with_capacity(ops.len());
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
    for (i, op) in ops.iter().enumerate() {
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
            Op::Ask { .. } => return Err(at("an answer that asks holds no other op".into())),
            Op::Preset { name } => {
                if name.as_deref().is_some_and(|n| n != "software engineering") {
                    return Err(at("unknown preset".into()));
                }
                Op::Preset { name: name.clone() }
            }
            Op::Policy { lens, policy } => {
                let real = names.get(lens).cloned().unwrap_or_else(|| lens.clone());
                if !work.lenses.get(&real).is_some_and(|l| !l.removed) { return Err(at(format!("no lens `{lens}`"))); }
                if let Some(p) = policy {
                    name_ok("policy name", &p.name).map_err(at)?;
                    if p.slots.is_empty() || p.slots.len() > 16 { return Err(at("policy needs 1..16 slots".into())); }
                    for slot in &p.slots {
                        name_ok("slot", &slot.slot).map_err(at)?;
                        if slot.kinds.is_empty() || slot.kinds.len() > 16 { return Err(at("slot needs 1..16 kinds".into())); }
                        for kind in &slot.kinds { name_ok("kind", kind).map_err(at)?; }
                    }
                }
                Op::Policy { lens: real, policy: policy.clone() }
            }
            Op::Lens { id, stuffed, follow, blocked } => {
                let real = names.get(id).cloned().unwrap_or_else(|| id.clone());
                if !work.lenses.contains_key(&real) {
                    temp_ok(id, &names).map_err(at)?;
                    if stuffed.is_empty() { return Err(at("new lens has no stuffed fragments".into())); }
                    head.lens += 1;
                    names.insert(id.clone(), format!("l{}", head.lens));
                } else if work.lenses.get(&real).is_some_and(|l| l.removed) {
                    return Err(at(format!("lens `{id}` is removed")));
                }
                if stuffed.len() + follow.len() + blocked.len() > MAX_OPS * 3 { return Err(at("lens lists too long".into())); }
                let mut real_stuffed = Vec::new();
                for id in stuffed { real_stuffed.push(frag(id, &names, &work).map_err(at)?); }
                let mut real_blocked = Vec::new();
                for id in blocked {
                    let fragment_shape = id.strip_prefix('f').is_some_and(|tail| !tail.is_empty() && tail.bytes().all(|b| b.is_ascii_digit()));
                    if id.starts_with('@') || fragment_shape || work.fragments.contains_key(id) { real_blocked.push(frag(id, &names, &work).map_err(at)?); }
                    else { name_ok("blocked label", id).map_err(at)?; real_blocked.push(id.clone()); }
                }
                for label in follow { name_ok("follow label", label).map_err(at)?; }
                Op::Lens { id: names.get(id).cloned().unwrap_or(real), stuffed: real_stuffed, follow: follow.clone(), blocked: real_blocked }
            }
            Op::Move { ordering, entry, after } => {
                let ordering = names.get(ordering).cloned().unwrap_or_else(|| ordering.clone());
                if !work.lenses.get(&ordering).is_some_and(|l| !l.removed) && !work.fragments.get(&ordering).is_some_and(|f| !f.retracted && crate::lens::is_document(&f.kind)) {
                    return Err(at(format!("no lens or document `{ordering}`")));
                }
                let entry = frag(entry, &names, &work).map_err(at)?;
                let after = after.as_ref().map(|id| frag(id, &names, &work)).transpose().map_err(at)?;
                if let Some(lens) = work.lenses.get(&ordering).filter(|l| !l.removed) {
                    let members = crate::lens::members(&work, lens);
                    if !members.contains(&entry) { return Err(at(format!("entry `{entry}` outside lens"))); }
                    if after.as_ref().is_some_and(|id| id == &entry || !members.contains(id)) { return Err(at("after is outside lens or is entry".into())); }
                } else if work.fragments.get(&ordering).is_some_and(|f| !f.retracted && crate::lens::is_document(&f.kind)) {
                    let members = crate::lens::document_members(&work, &ordering);
                    if entry == ordering || !members.contains(&entry) { return Err(at(format!("entry `{entry}` outside document"))); }
                    if after.as_ref().is_some_and(|id| id == &entry || !members.contains(id) || crate::lens::parent(&work,id) != crate::lens::parent(&work,&entry)) {
                        return Err(at("after is outside the same section".into()));
                    }
                } else { return Err(at(format!("no lens or document `{ordering}`"))); }
                Op::Move { ordering, entry, after }
            }
        };
        // Fold into the working copy so later ops see earlier ones (seq and cause do not matter).
        work.apply(&Change { seq: 0, cause: Cause { utt: 0 }, op: stored.clone() });
        out.push(stored);
    }
    Ok((out, head, work, names))
}

/// Applies an agent answer for an utterance: checks it, then appends its changes, updates the fold,
/// and sets the utterance's status (`translated`, or `asked` when the answer asks), with the
/// fragments it is about. An applied answer closes the open question of an earlier utterance
/// (F-TRN-5); an ask replaces it. Returns the number of changes. On an error nothing is written;
/// the caller sets the utterance's status.
pub fn apply(utt: u64, answer: &str) -> Result<usize, String> {
    if utterance(utt).is_none() {
        return Err(format!("no utterance {utt}"));
    }
    let parsed = parse(answer).map_err(|e| {
        // An op outside the closed set breaks a rule; anything else is unreadable.
        if e.starts_with("op ") { e } else { format!("could not read: {e}") }
    })?;
    let mut fold = load_fold();
    let Checked { ops, mut head, touched } = check(&parsed, &fold, &load_head())?;
    let asked = matches!(ops.first(), Some(Op::Ask { .. }));
    let mut frags = BTreeSet::new();
    let mut rels = BTreeSet::new();
    let mut gone = BTreeSet::new();
    let mut lenses = BTreeSet::new();
    for op in ops.iter().cloned() {
        head.change += 1;
        let change = Change { seq: head.change, cause: Cause { utt }, op };
        let unrelated = matches!(&change.op, Op::Unrelate { .. });
        let (f, r) = fold.apply(&change);
        match &change.op { Op::Lens { id, .. } => { lenses.insert(id.clone()); }, Op::Move { ordering, .. } => { if fold.lenses.contains_key(ordering) { lenses.insert(ordering.clone()); } }, Op::Policy { lens, .. } => { lenses.insert(lens.clone()); }, _ => {} }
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
    for id in &lenses { if let Some(l) = fold.lenses.get(id) { write(&format!("l/{id}"), l); } }
    write("view", &fold.index);
    if let Some(open) = head.ask.filter(|&a| a != utt) {
        let mut s = status(open).unwrap_or_default();
        s.answered = Some(utt);
        write(&format!("s/{open}"), &s);
    }
    head.ask = asked.then_some(utt);
    save_head(&head);
    let mut s = status(utt).unwrap_or_default();
    s.utt = utt;
    s.state = if asked { "asked" } else { "translated" }.into();
    s.cause = None;
    s.touched = touched;
    write(&format!("s/{utt}"), &s);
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
        let status = status(seq)
            .unwrap_or(Status { utt: seq, state: "pending".into(), ..Status::default() });
        pending |= status.state == "pending";
        let caused = changes.iter().filter(|c| c.cause.utt == seq).map(|c| c.seq).collect();
        log.push(LogRow { utterance, status, changes: caused });
    }
    let fragments =
        fold.index.fragments.iter().filter_map(|id| fold.fragments.get(id).cloned()).collect();
    let relations =
        fold.index.relations.iter().filter_map(|id| fold.relations.get(id).cloned()).collect();
    let lenses = fold.index.lenses.iter().filter_map(|id| fold.lenses.get(id).cloned()).collect();
    let focus = fold.index.focus.clone();
    Snapshot { log, changes, fragments, relations, lenses, preset: fold.index.preset, focus, pending, question: head.ask }
}

#[cfg(test)]
mod tests {
    use super::*;

    // F-PCK-6: a spoken policy is checked, stored on its lens, and survives a reload.
    #[test]
    fn ac2_policy_choice_is_checked_and_persisted() {
        fresh();
        append("Make a cut and order it", 1).unwrap();
        apply(1, r#"{"ops":[{"op":"create","id":"@a","kind":"goal","body":"Goal"},{"op":"lens","id":"@l","stuffed":["@a"],"follow":[],"blocked":[]},{"op":"policy","lens":"@l","policy":{"name":"goal first","slots":[{"slot":"goals","kinds":["goal"]}]}}],"confidence":0.9}"#).unwrap();
        let fold = load_fold();
        assert_eq!(fold.lenses["l1"].policy.as_ref().unwrap().name, "goal first");
        append("Bad policy", 2).unwrap();
        let err = apply(2, r#"{"ops":[{"op":"policy","lens":"l1","policy":{"name":"empty","slots":[]}}],"confidence":0.9}"#).unwrap_err();
        assert!(err.contains("slots"));
        assert_eq!(load_fold().lenses["l1"].policy.as_ref().unwrap().name, "goal first");
    }

    // F-PCK-10: authored moves must stay inside the document and its section.
    #[test]
    fn ac1_document_moves_are_checked_and_persisted() {
        fresh();
        append("Make a document", 1).unwrap();
        apply(1, r#"{"ops":[{"op":"create","id":"@d","kind":"functional","body":"Functional"},{"op":"create","id":"@s","kind":"section","body":"Map"},{"op":"relate","id":"@r1","from":"@s","to":"@d","label":"part-of"},{"op":"create","id":"@a","kind":"statement","body":"First"},{"op":"relate","id":"@r2","from":"@a","to":"@s","label":"part-of"},{"op":"create","id":"@b","kind":"statement","body":"Second"},{"op":"relate","id":"@r3","from":"@b","to":"@s","label":"part-of"}],"confidence":0.9}"#).unwrap();
        append("Second first", 2).unwrap();
        apply(2, r#"{"ops":[{"op":"move","ordering":"f1","entry":"f4"}],"confidence":0.9}"#).unwrap();
        assert!(crate::lens::compile_document(&load_fold(), "f1").find("Second").unwrap() < crate::lens::compile_document(&load_fold(), "f1").find("First").unwrap());
        append("Outside", 3).unwrap();
        assert!(apply(3, r#"{"ops":[{"op":"move","ordering":"f1","entry":"f1"}],"confidence":0.9}"#).is_err());
    }

    #[test]
    fn s470_r1_policy_caps_slots_and_kinds_at_16() {
        fresh();
        append("make lens", 1).unwrap();
        apply(1, r#"{"ops":[{"op":"create","id":"@a","kind":"goal","body":"A"},{"op":"lens","id":"@l","stuffed":["@a"],"follow":[],"blocked":[]}],"confidence":0.9}"#).unwrap();
        let slot = |n: usize| serde_json::json!({"slot":"s","kinds":(0..n).map(|i|format!("k{i}")).collect::<Vec<_>>()});
        let answer = |slots: Vec<serde_json::Value>| serde_json::json!({"ops":[{"op":"policy","lens":"l1","policy":{"name":"bounded","slots":slots}}],"confidence":0.9}).to_string();
        append("16 by 16", 2).unwrap();
        apply(2, &answer((0..16).map(|_|slot(16)).collect())).unwrap();
        append("17 slots", 3).unwrap();
        assert!(apply(3, &answer((0..17).map(|_|slot(1)).collect())).unwrap_err().contains("1..16 slots"));
        append("17 kinds", 4).unwrap();
        assert!(apply(4, &answer(vec![slot(17)])).unwrap_err().contains("1..16 kinds"));
        assert_eq!(load_fold().lenses["l1"].policy.as_ref().unwrap().slots.len(), 16);
    }

    // F-REL-5, F-REL-6: preset is a cited choice and survives a new fold read.
    #[test]
    fn ac1_preset_choice_persists_and_can_be_cleared() {
        fresh();
        append("Use software engineering", 1).unwrap();
        apply(1, r#"{"ops":[{"op":"preset","name":"software engineering"}],"confidence":0.9}"#).unwrap();
        assert_eq!(snapshot().preset.as_deref(), Some("software engineering"));
        append("No preset", 2).unwrap();
        apply(2, r#"{"ops":[{"op":"preset","name":null}],"confidence":0.9}"#).unwrap();
        assert_eq!(snapshot().preset, None);
    }

    #[test]
    #[allow(non_snake_case)]
    fn regress_S465_line_left_pending_by_a_dropped_turn_can_be_retried() {
        fresh();
        assert_eq!(append("Third line, then the tab reloads.", 1), Ok(1));
        // watane refuses a cancelled call's commit, so only the `pending` committed before the turn stays.
        assert_eq!(retry(1), Ok(()), "a line whose turn was dropped stays pending with no way to retry");
    }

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

    #[test]
    fn adv_S410_retracted_text_in_compiled_cut() {
        fresh();
        append("notes", 1).unwrap();
        apply(1, r#"{"ops":[{"op":"create","id":"@s","kind":"statement","body":"SECRET-RETRACTED"},{"op":"create","id":"@b","kind":"statement","body":"Public"},{"op":"relate","id":"@r","from":"@b","to":"@s","label":"part-of"}],"confidence":0.9}"#).unwrap();
        append("drop the secret", 2).unwrap();
        apply(2, r#"{"ops":[{"op":"retract","id":"f1"}],"confidence":0.9}"#).unwrap();
        append("lens on public", 3).unwrap();
        apply(3, r#"{"ops":[{"op":"lens","id":"@l","stuffed":["f2"],"follow":[],"blocked":[]}],"confidence":0.9}"#).unwrap();
        let fold = load_fold();
        let cut = crate::lens::compile(&fold, fold.lenses.get("l1").unwrap());
        assert!(!cut.contains("SECRET-RETRACTED"), "{cut:?}");
    }

    #[test]
    fn blocked_unknown_fragment_id_is_rejected() {
        fresh();
        append("first", 1).unwrap();
        apply(1, r#"{"ops":[{"op":"create","id":"@a","kind":"statement","body":"A"}],"confidence":0.9}"#).unwrap();
        let err = rejected(r#"{"ops":[{"op":"lens","id":"@l","stuffed":["f1"],"follow":[],"blocked":["f99"]}],"confidence":0.9}"#);
        assert!(err.contains("no fragment `f99`"), "{err}");
    }

    #[test]
    fn ac1_lens_versions_and_removal_cite_each_line() {
        fresh();
        append("make lens", 1).unwrap();
        apply(1, r#"{"ops":[{"op":"create","id":"@a","kind":"statement","body":"A"},{"op":"lens","id":"@lens","stuffed":["@a"],"follow":["realises"],"blocked":[]}],"confidence":0.9}"#).unwrap();
        let s = snapshot();
        assert_eq!(s.lenses.len(), 1);
        let id = s.lenses[0].id.clone();
        assert_eq!(s.lenses[0].versions.len(), 1);
        assert_eq!(s.lenses[0].versions[0].utt, 1);
        append("change lens", 2).unwrap();
        apply(2, &format!(r#"{{"ops":[{{"op":"lens","id":"{id}","stuffed":["f1"],"follow":[],"blocked":[]}}],"confidence":0.9}}"#)).unwrap();
        assert_eq!(snapshot().lenses[0].versions.len(), 2);
        append("remove lens", 3).unwrap();
        apply(3, &format!(r#"{{"ops":[{{"op":"lens","id":"{id}","stuffed":[],"follow":[],"blocked":[]}}],"confidence":0.9}}"#)).unwrap();
        assert!(snapshot().lenses[0].removed);
        assert_eq!(snapshot().lenses[0].versions[2].utt, 3);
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
        assert!(!s.pending, "apply marks the utterance translated");
        assert_eq!(s.log[0].status.state, "translated");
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
            (r#"{"ops":[{"op":"move","ordering":"o","entry":"e"}],"confidence":0.9}"#.into(), "no lens"),
            (r#"{"ops":[{"op":"ask","question":"q","proposals":[]}],"confidence":0.9}"#.into(), "proposes"),
            (r#"{"ops":[{"op":"lens","id":"@l","stuffed":[],"follow":[],"blocked":[]}],"confidence":0.9}"#.into(), "new lens has no stuffed"),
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
            (r#"{"ops":[{"op":"create","id":"@new","kind":"k","body":"b"}],"confidence":0.9,"touched":["@new"]}"#.into(), "touched"),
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

    /// J1's first line, then two map statements under one section (f5 section, f6, f7).
    fn two_maps() {
        fresh();
        append("line", 1).expect("append");
        apply(1, J1_FIRST).expect("apply");
        append("maps", 2).expect("append");
        apply(2, r#"{"ops":[{"op":"create","id":"@m","kind":"section","body":"Map"},
          {"op":"create","id":"@a","kind":"statement","body":"The app shows nearby bikes on a map."},
          {"op":"create","id":"@b","kind":"statement","body":"The map shows where bikes can be parked."},
          {"op":"focus","ids":["@b"]}],"confidence":0.9}"#).expect("apply");
    }

    const DROP: &str = r#"{"ops":[{"op":"ask","question":"Which map statement?","proposals":[{"op":"retract","id":"f6"},{"op":"retract","id":"f7"}]}],"confidence":0.5,"touched":["f6","f7"]}"#;

    #[test]
    fn ac1_an_ask_applies_nothing_but_the_question() {
        two_maps();
        append("drop the map thing", 3).expect("append");
        let before = snapshot();
        assert_eq!(apply(3, DROP), Ok(1));
        let s = snapshot();
        assert_eq!((s.fragments.clone(), s.relations.clone(), s.focus.clone()), (before.fragments, before.relations, before.focus));
        let c = s.changes.last().expect("the ask");
        assert_eq!(c.cause, Cause { utt: 3 });
        assert_eq!(c.op, Op::Ask {
            question: "Which map statement?".into(),
            proposals: vec![serde_json::json!({"op":"retract","id":"f6"}), serde_json::json!({"op":"retract","id":"f7"})],
        });
        let st = status(3).expect("status");
        assert_eq!((st.state.as_str(), st.touched.clone()), ("asked", vec!["f6".to_string(), "f7".to_string()]));
        assert_eq!(s.question, Some(3));
        assert!(!s.pending);
        let (utt, q, proposals) = open_question().expect("open");
        assert_eq!((utt, q.as_str(), proposals.len()), (3, "Which map statement?", 2));
    }

    #[test]
    fn ac2_a_bad_ask_rejects_the_whole_answer() {
        two_maps();
        append("drop", 3).expect("append");
        let cases = [
            (r#"{"ops":[{"op":"ask","question":"q","proposals":[{"op":"retract","id":"f99"}]}],"confidence":0.9}"#, "no fragment"),
            (r#"{"ops":[{"op":"ask","question":"q","proposals":[{"op":"ask","question":"r","proposals":[]}]}],"confidence":0.9}"#, "question inside"),
            (r#"{"ops":[{"op":"ask","question":"q","proposals":[{"op":"move","ordering":"o","entry":"e"}]}],"confidence":0.9}"#, "no lens"),
            (r#"{"ops":[{"op":"ask","question":"q","proposals":[{"op":"lens","id":"@l","stuffed":[],"follow":[],"blocked":[]}]}],"confidence":0.9}"#, "new lens has no stuffed"),
            (r#"{"ops":[{"op":"ask","question":"q","proposals":[{"op":"teleport"}]}],"confidence":0.9}"#, "closed set"),
            (r#"{"ops":[{"op":"ask","question":" ","proposals":[{"op":"retract","id":"f6"}]}],"confidence":0.9}"#, "empty question"),
            (r#"{"ops":[{"op":"retract","id":"f6"},{"op":"ask","question":"q","proposals":[{"op":"retract","id":"f6"}]}],"confidence":0.9}"#, "no other op"),
            (r#"{"ops":[{"op":"ask","question":"q","proposals":[{"op":"retract","id":"f6"}]},{"op":"retract","id":"f7"}],"confidence":0.9}"#, "no other op"),
        ];
        for (answer, want) in cases {
            let before = kv::dump();
            let err = apply(3, answer).expect_err(answer);
            assert_eq!(kv::dump(), before, "{answer}");
            assert!(err.contains(want), "{answer}: got `{err}`, want `{want}`");
        }
    }

    #[test]
    fn ac3_an_unsure_answer_becomes_a_question() {
        two_maps();
        append("drop the map thing", 3).expect("append");
        assert_eq!(apply(3, r#"{"ops":[{"op":"retract","id":"f6"}],"confidence":0.4}"#), Ok(1));
        let s = snapshot();
        assert_eq!(s.changes.last().map(|c| c.op.clone()), Some(Op::Ask {
            question: UNSURE_QUESTION.into(),
            proposals: vec![serde_json::json!({"op":"retract","id":"f6"})],
        }));
        assert!(!s.fragments.iter().any(|f| f.retracted));
        append("hm", 4).expect("append");
        let before = kv::dump();
        assert!(apply(4, r#"{"ops":[],"confidence":0.4}"#).unwrap_err().contains("unsure"));
        assert_eq!(kv::dump(), before);
    }

    #[test]
    fn ac4_the_next_answer_settles_the_question() {
        two_maps();
        append("drop the map thing", 3).expect("append");
        apply(3, DROP).expect("ask");
        // A failed answer leaves it open.
        append("only the parking one", 4).expect("append");
        assert!(apply(4, "not JSON").is_err());
        assert_eq!(snapshot().question, Some(3));
        apply(4, r#"{"ops":[{"op":"retract","id":"f7"}],"confidence":0.9,"touched":["f7"]}"#).expect("answer");
        let s = snapshot();
        assert_eq!(s.question, None);
        assert_eq!(status(3).and_then(|st| st.answered), Some(4));
        assert_eq!(status(3).map(|st| st.state), Some("asked".into()));
        let f7 = s.fragments.iter().find(|f| f.id == "f7").expect("f7 stays in its history");
        assert!(f7.retracted);
        assert!(!s.fragments.iter().find(|f| f.id == "f6").expect("f6").retracted);
        let last = s.changes.last().expect("retract");
        assert_eq!((last.cause.utt, &last.op), (4, &Op::Retract { id: "f7".into() }));
        assert!(s.changes.iter().filter(|c| c.cause.utt == 3).all(|c| matches!(c.op, Op::Ask { .. })));
        // An answer with no ops settles it too; a new ask replaces an open one.
        append("drop the map thing", 5).expect("append");
        apply(5, DROP.replace(r#",{"op":"retract","id":"f7"}"#, "").as_str()).expect("ask");
        append("ask again", 6).expect("append");
        apply(6, DROP.replace(r#",{"op":"retract","id":"f7"}"#, "").as_str()).expect("ask again");
        assert_eq!((status(5).and_then(|s| s.answered), snapshot().question), (Some(6), Some(6)));
        append("never mind", 7).expect("append");
        assert_eq!(apply(7, r#"{"ops":[],"confidence":0.9}"#), Ok(0));
        assert_eq!((status(6).and_then(|s| s.answered), snapshot().question), (Some(7), None));
    }

    #[test]
    fn ac5_touched_fragments_outside_the_focus_take_it() {
        two_maps();
        assert_eq!(snapshot().focus, vec!["f7".to_string()]);
        append("back to the bikes", 3).expect("append");
        assert_eq!(apply(3, r#"{"ops":[],"confidence":0.9,"touched":["f1"]}"#), Ok(1));
        let s = snapshot();
        assert_eq!(s.focus, vec!["f1".to_string()]);
        assert_eq!(s.changes.last().map(|c| (c.cause.utt, c.op.clone())), Some((3, Op::Focus { ids: vec!["f1".into()] })));
        assert_eq!(status(3).map(|st| st.touched), Some(vec!["f1".to_string()]));
        append("the bikes again", 4).expect("append");
        assert_eq!(apply(4, r#"{"ops":[],"confidence":0.9,"touched":["f1"]}"#), Ok(0));
        // An explicit focus wins; a retracted touched fragment is not focused.
        append("x", 5).expect("append");
        assert_eq!(apply(5, r#"{"ops":[{"op":"retract","id":"f6"}],"confidence":0.9,"touched":["f6"]}"#), Ok(1));
        assert_eq!(snapshot().focus, vec!["f1".to_string()]);
    }

    #[test]
    fn ac6_retry_requeues_an_unfinished_line_and_fences_old_attempt() {
        fresh();
        append("line", 1).expect("append");
        assert!(current_attempt(1, 0));
        retry(1).expect("retry pending after a dropped caller");
        assert!(!current_attempt(1, 0), "the old turn must not apply");
        assert!(current_attempt(1, 1));
        assert!(retry(9).unwrap_err().starts_with("no_utterance"));
        set_status(1, "untranslated", Some("the agent failed: x"));
        retry(1).expect("retry");
        let st = status(1).expect("status");
        assert_eq!((st.state.as_str(), st.cause, st.tries), ("pending", None, 2));
        set_status(1, "untranslated", Some("again"));
        retry(1).expect("retry");
        assert_eq!(status(1).map(|s| s.tries), Some(3));
    }

    #[test]
    fn regress_s465_new_page_recovers_stranded_line_and_fences_old_answer() {
        fresh();
        append("line", 1).expect("append");
        assert!(recover_pending());
        let s = status(1).expect("status");
        assert_eq!(s.state, "untranslated");
        assert!(s.cause.unwrap().contains("Try again"));
        assert!(!current_attempt(1, 0));
        retry(1).expect("retry recovered line");
        assert!(current_attempt(1, 2));
        assert!(recover_pending()); // a new page may recover this retry too
        assert!(!current_attempt(1, 2));
    }

    #[test]
    fn ac7_older_records_still_read() {
        fresh();
        kv::put("s/1", br#"{"utt":1,"state":"translated"}"#);
        kv::put("head", br#"{"utt":1,"change":0,"frag":0,"rel":0,"session":null,"turn":null,"queue":[]}"#);
        assert_eq!(status(1), Some(Status { utt: 1, state: "translated".into(), ..Status::default() }));
        assert_eq!(load_head().ask, None);
        // A new status record without the new fields is written as before.
        set_status(1, "translated", None);
        assert_eq!(kv::get("s/1").map(|b| String::from_utf8(b).unwrap()), Some(r#"{"utt":1,"state":"translated"}"#.to_string()));
    }
}

#[cfg(test)]
mod replay_fixture {
    use super::*;
    use serde_json::{json, Value};

    /// The page's view as `lib.rs` `to_wit` maps it (the source: change that mapping, change this
    /// copy), limited to the fields replay reads. Kept here because unit tests of `store` cannot
    /// build WIT values.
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
        // J1 and J2's three lines: the later turns of the fixture are J3, J4 and J7's.
        for turn in j1["turns"].as_array().unwrap().iter().take(3) {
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
