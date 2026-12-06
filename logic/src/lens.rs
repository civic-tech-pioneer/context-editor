//! Lens resolution and exact cut compilation (design/TECHNICAL.md sections 5, 6 and 9).
use std::collections::{BTreeMap, BTreeSet, VecDeque};
use crate::model::{Lens, Relation};
use crate::store::Fold;

pub fn marks(fold: &Fold, lens: &Lens) -> BTreeMap<String, &'static str> {
    let rule = lens.latest();
    let live: BTreeSet<_> = fold.fragments.values().filter(|f| !f.retracted).map(|f| f.id.clone()).collect();
    let blocked: BTreeSet<_> = rule.blocked.iter().filter(|id| live.contains(*id)).cloned().collect();
    let stuffed: BTreeSet<_> = rule.stuffed.iter().filter(|id| live.contains(*id) && !blocked.contains(*id)).cloned().collect();
    let mut result: BTreeMap<String, &'static str> = live.iter().map(|id| (id.clone(), "outside")).collect();
    for id in &blocked { result.insert(id.clone(), "blocked"); }
    for id in &stuffed { result.insert(id.clone(), "stuffed"); }
    let mut queue: VecDeque<String> = stuffed.iter().cloned().collect();
    while let Some(id) = queue.pop_front() {
        for r in fold.relations.values() {
            if !rule.follow.contains(&r.label) || rule.blocked.contains(&r.label) { continue; }
            let next = if r.from == id { &r.to } else if r.to == id { &r.from } else { continue };
            if !live.contains(next) || blocked.contains(next) || result.get(next) != Some(&"outside") { continue; }
            result.insert(next.clone(), "reachable"); queue.push_back(next.clone());
        }
    }
    result
}

pub fn members(fold: &Fold, lens: &Lens) -> Vec<String> {
    let marks = marks(fold, lens);
    fold.index.fragments.iter().filter(|id| matches!(marks.get(*id), Some(&"stuffed" | &"reachable"))).cloned().collect()
}

fn path<'a>(id: &'a str, fold: &'a Fold) -> Vec<String> {
    let mut seen = BTreeSet::new(); let mut ids = vec![id.to_string()]; seen.insert(id.to_string());
    let mut at = id;
    while let Some(r) = fold.relations.values().find(|r| r.label == "part-of" && r.from == at && !seen.contains(&r.to)) {
        if fold.fragments.get(&r.to).is_some_and(|f| !f.retracted) { ids.push(r.to.clone()); }
        seen.insert(r.to.clone()); at = &r.to;
    }
    ids.reverse(); ids
}

fn doc(id: &str, fold: &Fold) -> String {
    path(id, fold).into_iter().find(|x| fold.fragments.get(x).is_some_and(|f| matches!(f.kind.as_str(), "vision" | "functional" | "technical" | "document"))).unwrap_or_else(|| id.to_string())
}

fn comes_before(r: &Relation) -> Option<(&str, &str)> {
    match r.label.as_str() { "part-of" | "realises" => Some((&r.to, &r.from)), _ => None }
}

pub fn compile(fold: &Fold, lens: &Lens) -> String {
    let members = members(fold, lens); let selected: BTreeSet<_> = members.iter().cloned().collect();
    let creation: BTreeMap<_, _> = fold.index.fragments.iter().enumerate().map(|(i,id)| (id.clone(),i)).collect();
    let docs: BTreeMap<_, _> = members.iter().map(|id| (id.clone(),doc(id,fold))).collect();
    let mut remaining = members.clone(); let mut ordered = Vec::new();
    // Stable topological order: dependencies first, document groups and creation order for ties.
    while !remaining.is_empty() {
        let placed: BTreeSet<_> = ordered.iter().cloned().collect();
        let ready: Vec<_> = remaining.iter().filter(|id| !fold.relations.values().any(|r| {
            comes_before(r).is_some_and(|(before, after)| after == id.as_str() && selected.contains(before) && !placed.contains(before))
        })).cloned().collect();
        let candidates = if ready.is_empty() { &remaining } else { &ready }; // cycles retain ties
        let previous_doc = ordered.last().and_then(|id| docs.get(id));
        let next = candidates.iter().min_by_key(|id| {
            let same = previous_doc.is_some_and(|d| Some(d) == docs.get(*id));
            (!same, docs.get(*id).and_then(|d| creation.get(d)).copied().unwrap_or(usize::MAX), creation.get(*id).copied().unwrap_or(usize::MAX))
        }).unwrap().clone();
        remaining.retain(|id| id != &next); ordered.push(next);
    }
    for m in &lens.ordering {
        if !selected.contains(&m.entry) { continue; }
        ordered.retain(|id| id != &m.entry);
        let at = m.after.as_ref().and_then(|id| ordered.iter().position(|x| x == id)).map_or(0, |i| i + 1);
        ordered.insert(at, m.entry.clone());
    }
    ordered.into_iter().filter_map(|id| fold.fragments.get(&id).map(|f| {
        let mut path = path(&id,fold);
        path.pop(); // The fragment's body appears below the heading, never inside it.
        let mut crumb = path.iter().filter_map(|x| fold.fragments.get(x).map(|f| f.body().split_whitespace().collect::<Vec<_>>().join(" "))).collect::<Vec<_>>();
        crumb.push(f.kind.clone());
        let body = if f.format == "mermaid" {
            let newline = if f.body().ends_with('\n') { "" } else { "\n" };
            format!("```mermaid\n{}{newline}```", f.body())
        } else { f.body().to_string() };
        format!("## {}\n\n{body}", crumb.join(" > "))
    })).collect::<Vec<_>>().join("\n\n")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::{Cause, Change, Op};
    fn add(f: &mut Fold, seq: u64, op: Op) { f.apply(&Change { seq, cause: Cause { utt: 1 }, op }); }
    #[test]
    fn multiline_body_keeps_heading_on_one_line() {
        let mut f = Fold::default();
        add(&mut f, 1, Op::Create {id:"s".into(),kind:"section".into(),body:"Map".into(),format:"text".into()});
        add(&mut f, 1, Op::Create {id:"g".into(),kind:"diagram".into(),body:"graph TD\n  A-->B".into(),format:"mermaid".into()});
        add(&mut f, 2, Op::Relate {id:"r1".into(),from:"g".into(),to:"s".into(),label:"part-of".into()});
        add(&mut f, 3, Op::Lens {id:"l1".into(),stuffed:vec!["g".into()],follow:vec![],blocked:vec![]});
        let text = compile(&f, f.lenses.get("l1").unwrap());
        assert!(!text.lines().next().unwrap().contains("graph TD"), "{text:?}");
        assert_eq!(text, "## Map > diagram\n\n```mermaid\ngraph TD\n  A-->B\n```");
    }
    #[test]
    fn ac2_blocked_never_reached_or_traversed() {
        let mut f = Fold::default();
        for id in ["a","b","c"] { add(&mut f, 1, Op::Create { id:id.into(),kind:"statement".into(),body:id.into(),format:"text".into() }); }
        add(&mut f, 2, Op::Relate {id:"r1".into(),from:"a".into(),to:"b".into(),label:"realises".into()});
        add(&mut f, 3, Op::Relate {id:"r2".into(),from:"b".into(),to:"c".into(),label:"realises".into()});
        add(&mut f, 4, Op::Lens {id:"l1".into(),stuffed:vec!["a".into()],follow:vec!["realises".into()],blocked:vec!["b".into()]});
        let m = marks(&f, f.lenses.get("l1").unwrap());
        assert_eq!(m["a"],"stuffed"); assert_eq!(m["b"],"blocked"); assert_eq!(m["c"],"outside");
    }

    #[test]
    fn ac3_ac4_latest_text_paths_dependencies_and_local_order() {
        let mut f = Fold::default();
        for (id,kind,body) in [("p","project","Bikes"),("d","functional","Functional"),("a","statement","Goal"),("b","statement","Constraint")] {
            add(&mut f, 1, Op::Create {id:id.into(),kind:kind.into(),body:body.into(),format:"text".into()});
        }
        for (id,from,to,label) in [("r1","d","p","part-of"),("r2","a","d","part-of"),("r3","b","d","part-of"),("r4","b","a","realises")] {
            add(&mut f, 2, Op::Relate {id:id.into(),from:from.into(),to:to.into(),label:label.into()});
        }
        add(&mut f, 3, Op::Revise {id:"a".into(),body:"New goal".into()});
        for id in ["l1","l2"] { add(&mut f, 4, Op::Lens {id:id.into(),stuffed:vec!["p".into(),"d".into(),"a".into(),"b".into()],follow:vec![],blocked:vec![]}); }
        let original = compile(&f,f.lenses.get("l1").unwrap());
        assert!(original.find("New goal").unwrap() < original.find("Constraint").unwrap());
        assert!(original.contains("## Bikes > Functional > statement\n\nNew goal"));
        assert!(!original.contains("\n\nGoal\n\n"));
        add(&mut f, 5, Op::Move {ordering:"l1".into(),entry:"b".into(),after:None});
        let moved = compile(&f,f.lenses.get("l1").unwrap());
        assert!(moved.find("Constraint").unwrap() < moved.find("New goal").unwrap());
        assert_eq!(compile(&f,f.lenses.get("l2").unwrap()), original);
        add(&mut f, 6, Op::Move {ordering:"l2".into(),entry:"a".into(),after:Some("b".into())});
        let after = compile(&f,f.lenses.get("l2").unwrap());
        assert!(after.find("Constraint").unwrap() < after.find("New goal").unwrap());
    }
}
