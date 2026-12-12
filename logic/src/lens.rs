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

pub fn is_document(kind: &str) -> bool { matches!(kind, "vision" | "functional" | "technical" | "document") }

/// A container's body is its title (TECHNICAL 6): its entry is the heading alone.
fn is_container(kind: &str) -> bool { is_document(kind) || matches!(kind, "project" | "section") }

fn doc(id: &str, fold: &Fold) -> String {
    path(id, fold).into_iter().find(|x| fold.fragments.get(x).is_some_and(|f| is_document(&f.kind))).unwrap_or_else(|| id.to_string())
}

fn title(body: &str) -> String { body.split_whitespace().collect::<Vec<_>>().join(" ") }

fn comes_before(r: &Relation) -> Option<(&str, &str)> {
    match r.label.as_str() { "part-of" | "realises" => Some((&r.to, &r.from)), _ => None }
}

pub fn compile(fold: &Fold, lens: &Lens) -> String {
    compile_members(fold, members(fold, lens), &lens.ordering, lens.policy.as_ref())
}

fn compile_members(fold: &Fold, members: Vec<String>, moves: &[crate::model::OrderMove], policy: Option<&crate::model::Policy>) -> String {
    let selected: BTreeSet<_> = members.iter().cloned().collect();
    let creation: BTreeMap<_, _> = fold.index.fragments.iter().enumerate().map(|(i,id)| (id.clone(),i)).collect();
    let docs: BTreeMap<_, _> = members.iter().map(|id| (id.clone(),doc(id,fold))).collect();
    let mut authored = BTreeMap::new();
    for document in docs.values().collect::<BTreeSet<_>>() {
        if fold.fragments.get(document).is_some_and(|f| is_document(&f.kind)) {
            for (position, id) in document_entries(fold, document).into_iter().enumerate() {
                authored.insert(id, position);
            }
        }
    }
    let slot = |id: &String| -> usize {
        let kind = fold.fragments.get(id).map(|f| f.kind.as_str()).unwrap_or("");
        policy.and_then(|p| p.slots.iter().position(|s| s.kinds.iter().any(|k| k == kind)))
            .unwrap_or(policy.map_or(0, |p| p.slots.len()))
    };
    let mut remaining = members.clone(); let mut ordered = Vec::new();
    // Stable topological order: dependencies first, document groups and creation order for ties.
    while !remaining.is_empty() {
        let placed: BTreeSet<_> = ordered.iter().cloned().collect();
        let ready: Vec<_> = remaining.iter().filter(|id| !fold.relations.values().any(|r| {
            comes_before(r).is_some_and(|(before, after)| after == id.as_str() && selected.contains(before) && !placed.contains(before))
        })).cloned().collect();
        let first_slot = remaining.iter().map(&slot).min().unwrap();
        let slot_members: Vec<_> = remaining.iter().filter(|id| slot(id) == first_slot).cloned().collect();
        let ready: Vec<_> = ready.into_iter().filter(|id| slot(id) == first_slot).collect();
        let candidates = if ready.is_empty() { &slot_members } else { &ready }; // cycles retain ties
        let previous_doc = ordered.last().and_then(|id| docs.get(id));
        let next = candidates.iter().min_by_key(|id| {
            let same = previous_doc.is_some_and(|d| Some(d) == docs.get(*id));
            (!same, docs.get(*id).and_then(|d| creation.get(d)).copied().unwrap_or(usize::MAX), authored.get(*id).or_else(|| creation.get(*id)).copied().unwrap_or(usize::MAX))
        }).unwrap().clone();
        remaining.retain(|id| id != &next); ordered.push(next);
    }
    for m in moves {
        if !selected.contains(&m.entry) { continue; }
        ordered.retain(|id| id != &m.entry);
        let at = m.after.as_ref().and_then(|id| ordered.iter().position(|x| x == id)).map_or(0, |i| i + 1);
        ordered.insert(at, m.entry.clone());
    }
    render(fold, ordered)
}

/// The live document and all live descendants reached only down part-of edges.
pub fn document_members(fold: &Fold, document: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut seen = BTreeSet::new();
    fn walk(fold: &Fold, at: &str, out: &mut Vec<String>, seen: &mut BTreeSet<String>) {
        if !seen.insert(at.to_string()) || !fold.fragments.get(at).is_some_and(|f| !f.retracted) { return; }
        out.push(at.to_string());
        for id in &fold.index.fragments {
            if fold.relations.values().any(|r| r.label == "part-of" && r.from == *id && r.to == at) {
                walk(fold, id, out, seen);
            }
        }
    }
    walk(fold, document, &mut out, &mut seen);
    out
}

pub fn parent(fold: &Fold, id: &str) -> Option<String> {
    fold.relations.values().find(|r| r.label == "part-of" && r.from == id).map(|r| r.to.clone())
}

/// Authored moves reorder siblings; a newly related part remains last in its section.
pub fn compile_document(fold: &Fold, document: &str) -> String {
    render(fold, document_entries(fold, document))
}

fn document_entries(fold: &Fold, document: &str) -> Vec<String> {
    let selected: BTreeSet<_> = document_members(fold, document).into_iter().collect();
    let moves = fold.index.document_order.get(document);
    let mut ordered = Vec::new();
    let mut seen = BTreeSet::new();
    fn walk(fold: &Fold, at: &str, selected: &BTreeSet<String>, moves: Option<&Vec<crate::model::OrderMove>>, ordered: &mut Vec<String>, seen: &mut BTreeSet<String>) {
        if !seen.insert(at.to_string()) { return; }
        ordered.push(at.to_string());
        // Part-of relation order is authored insertion order, including a part related later.
        let mut children: Vec<String> = fold.index.relations.iter().filter_map(|id| fold.relations.get(id))
            .filter(|r| r.label == "part-of" && r.to == at && selected.contains(&r.from))
            .map(|r| r.from.clone()).collect();
        let mut unique = BTreeSet::new();
        children.retain(|id| unique.insert(id.clone()));
        if let Some(moves) = moves { for m in moves {
            if !children.contains(&m.entry) { continue; }
            children.retain(|id| id != &m.entry);
            let at = m.after.as_ref().and_then(|id| children.iter().position(|x| x == id)).map_or(0, |i| i + 1);
            children.insert(at, m.entry.clone());
        }}
        for child in children { walk(fold, &child, selected, moves, ordered, seen); }
    }
    if selected.contains(document) { walk(fold, document, &selected, moves, &mut ordered, &mut seen); }
    ordered
}

fn render(fold: &Fold, ordered: Vec<String>) -> String {
    ordered.into_iter().filter_map(|id| fold.fragments.get(&id).map(|f| {
        let mut path = path(&id,fold);
        path.pop(); // A body appears once: below the heading, or as a container's last name.
        let mut crumb = path.iter().filter_map(|x| fold.fragments.get(x).map(|f| title(f.body()))).collect::<Vec<_>>();
        if is_container(&f.kind) && f.format != "mermaid" {
            crumb.push(title(f.body()));
            return format!("## {}", crumb.join(" > "));
        }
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
    // F-PCK-6: slot priority overrides dependencies across slots; within a slot they still win.
    #[test]
    fn ac2_policy_slots_order_the_cut() {
        let mut f = Fold::default();
        for (id, kind) in [("a", "task"), ("b", "goal"), ("c", "goal"), ("d", "misc")] {
            add(&mut f, 1, Op::Create { id:id.into(), kind:kind.into(), body:id.into(), format:"text".into() });
        }
        add(&mut f, 2, Op::Relate { id:"r1".into(), from:"b".into(), to:"a".into(), label:"realises".into() });
        add(&mut f, 3, Op::Relate { id:"r2".into(), from:"c".into(), to:"b".into(), label:"realises".into() });
        add(&mut f, 4, Op::Lens { id:"l1".into(), stuffed:vec!["a".into(),"b".into(),"c".into(),"d".into()], follow:vec![], blocked:vec![] });
        add(&mut f, 5, Op::Policy { lens:"l1".into(), policy:Some(crate::model::Policy { name:"reader".into(), slots:vec![crate::model::PolicySlot { slot:"goal".into(), kinds:vec!["goal".into()] }, crate::model::PolicySlot { slot:"task".into(), kinds:vec!["task".into()] }] }) });
        let text = compile(&f, f.lenses.get("l1").unwrap());
        assert!(text.find("\nb\n").unwrap() < text.find("\nc\n").unwrap(), "{text}");
        assert!(text.find("\nc\n").unwrap() < text.find("\na\n").unwrap(), "{text}");
        assert!(text.find("\na\n").unwrap() < text.find("\nd").unwrap(), "{text}");
    }

    // F-PCK-10: a document's cut contains its parts in authored order, with new parts last.
    #[test]
    fn ac1_document_compiles_its_parts_in_authored_order() {
        let mut f = Fold::default();
        for (id,kind,body) in [("d","functional","Functional"),("s","section","Map"),("a","statement","First"),("b","statement","Second")] {
            add(&mut f, 1, Op::Create { id:id.into(),kind:kind.into(),body:body.into(),format:"text".into() });
        }
        for (n,from,to) in [("r1","s","d"),("r2","a","s"),("r3","b","s")] {
            add(&mut f, 2, Op::Relate {id:n.into(),from:from.into(),to:to.into(),label:"part-of".into()});
        }
        let text = compile_document(&f,"d");
        assert!(text.find("First").unwrap() < text.find("Second").unwrap());
        add(&mut f, 3, Op::Move {ordering:"d".into(),entry:"b".into(),after:None});
        let text = compile_document(&f,"d");
        assert!(text.find("Second").unwrap() < text.find("First").unwrap());
        add(&mut f, 4, Op::Create {id:"c".into(),kind:"statement".into(),body:"New".into(),format:"text".into()});
        add(&mut f, 5, Op::Relate {id:"r4".into(),from:"c".into(),to:"s".into(),label:"part-of".into()});
        let text = compile_document(&f,"d");
        assert!(text.find("First").unwrap() < text.find("New").unwrap());
    }

    #[test]
    fn a_part_related_later_is_last_in_its_section() {
        let mut f = Fold::default();
        for (id,kind,body) in [("d","functional","Functional"),("s","section","Map"),("x","statement","Old"),("a","statement","First")] {
            add(&mut f, 1, Op::Create { id:id.into(),kind:kind.into(),body:body.into(),format:"text".into() });
        }
        for (n,from,to) in [("r1","s","d"),("r2","a","s"),("r3","x","s")] {
            add(&mut f, 2, Op::Relate {id:n.into(),from:from.into(),to:to.into(),label:"part-of".into()});
        }
        let text = compile_document(&f,"d");
        assert!(text.find("First").unwrap() < text.find("Old").unwrap(), "{text}");
    }

    #[test]
    fn s470_r1_lens_cut_uses_document_relation_order_for_ties() {
        let mut f = Fold::default();
        for (id,kind) in [("doc","document"),("old","statement"),("first","statement")] {
            add(&mut f, 1, Op::Create {id:id.into(),kind:kind.into(),body:id.into(),format:"text".into()});
        }
        add(&mut f, 2, Op::Relate {id:"r1".into(),from:"first".into(),to:"doc".into(),label:"part-of".into()});
        add(&mut f, 3, Op::Relate {id:"r2".into(),from:"old".into(),to:"doc".into(),label:"part-of".into()});
        add(&mut f, 4, Op::Lens {id:"l1".into(),stuffed:vec!["doc".into(),"old".into(),"first".into()],follow:vec![],blocked:vec![]});
        let text = compile(&f,f.lenses.get("l1").unwrap());
        assert!(text.find("first").unwrap() < text.find("old").unwrap(), "{text}");
    }

    #[test]
    fn s470_r1_dependency_wins_inside_a_policy_slot() {
        let mut f = Fold::default();
        for id in ["dependent", "needed"] {
            add(&mut f, 1, Op::Create {id:id.into(),kind:"goal".into(),body:id.into(),format:"text".into()});
        }
        add(&mut f, 2, Op::Relate {id:"r1".into(),from:"dependent".into(),to:"needed".into(),label:"realises".into()});
        add(&mut f, 3, Op::Lens {id:"l1".into(),stuffed:vec!["dependent".into(),"needed".into()],follow:vec![],blocked:vec![]});
        add(&mut f, 4, Op::Policy {lens:"l1".into(),policy:Some(crate::model::Policy {name:"goals".into(),slots:vec![crate::model::PolicySlot {slot:"goal".into(),kinds:vec!["goal".into()]}]})});
        let cut = compile(&f,f.lenses.get("l1").unwrap());
        assert!(cut.find("needed").unwrap() < cut.find("dependent").unwrap(), "{cut}");
    }

    #[test]
    fn s470_r1_document_move_changes_only_its_document() {
        let mut f = Fold::default();
        for (id,kind) in [("d1","document"),("d2","document"),("a","statement"),("b","statement"),("c","statement"),("d","statement")] {
            add(&mut f, 1, Op::Create {id:id.into(),kind:kind.into(),body:id.into(),format:"text".into()});
        }
        for (id,from,to) in [("r1","a","d1"),("r2","b","d1"),("r3","c","d2"),("r4","d","d2")] {
            add(&mut f, 2, Op::Relate {id:id.into(),from:from.into(),to:to.into(),label:"part-of".into()});
        }
        let before = compile_document(&f,"d2");
        add(&mut f, 3, Op::Move {ordering:"d1".into(),entry:"b".into(),after:None});
        assert!(compile_document(&f,"d1").find("\n\nb").unwrap() < compile_document(&f,"d1").find("\n\na").unwrap());
        assert_eq!(compile_document(&f,"d2"), before);
    }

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
        add(&mut f, 5, Op::Create { id:"d".into(),kind:"statement".into(),body:"d".into(),format:"text".into() });
        add(&mut f, 5, Op::Create { id:"e".into(),kind:"statement".into(),body:"e".into(),format:"text".into() });
        add(&mut f, 6, Op::Relate {id:"r3".into(),from:"d".into(),to:"a".into(),label:"realises".into()});
        add(&mut f, 6, Op::Relate {id:"r4".into(),from:"e".into(),to:"d".into(),label:"realises".into()});
        let m = marks(&f, f.lenses.get("l1").unwrap());
        assert_eq!(m["d"],"reachable"); assert_eq!(m["e"],"reachable");
        add(&mut f, 7, Op::Lens {id:"l1".into(),stuffed:vec!["a".into()],follow:vec!["realises".into()],blocked:vec!["realises".into()]});
        assert_eq!(marks(&f, f.lenses.get("l1").unwrap())["d"],"outside");
    }

    #[test]
    fn crumb_skips_retracted_parent_keeps_grandparent_and_collapses() {
        let mut f = Fold::default();
        add(&mut f, 1, Op::Create {id:"p".into(),kind:"project".into(),body:"Bike\n  sharing".into(),format:"text".into()});
        add(&mut f, 1, Op::Create {id:"s".into(),kind:"section".into(),body:"Gone".into(),format:"text".into()});
        add(&mut f, 1, Op::Create {id:"g".into(),kind:"diagram".into(),body:"graph TD\n".into(),format:"mermaid".into()});
        add(&mut f, 2, Op::Relate {id:"r1".into(),from:"g".into(),to:"s".into(),label:"part-of".into()});
        add(&mut f, 2, Op::Relate {id:"r2".into(),from:"s".into(),to:"p".into(),label:"part-of".into()});
        add(&mut f, 3, Op::Retract {id:"s".into()});
        add(&mut f, 4, Op::Lens {id:"l1".into(),stuffed:vec!["g".into()],follow:vec![],blocked:vec![]});
        assert_eq!(compile(&f, f.lenses.get("l1").unwrap()), "## Bike sharing > diagram\n\n```mermaid\ngraph TD\n```");
    }

    // #16, deputy decision 2026-12-06: a blocked or outside ancestor still names the path, and
    // only its name: none of its other text or its other parts enter the cut.
    #[test]
    fn blocked_ancestor_still_names_the_path() {
        let mut f = Fold::default();
        add(&mut f, 1, Op::Create {id:"g".into(),kind:"section".into(),body:"garden".into(),format:"text".into()});
        add(&mut f, 1, Op::Create {id:"s".into(),kind:"statement".into(),body:"Tomatoes need sun.".into(),format:"text".into()});
        add(&mut f, 1, Op::Create {id:"t".into(),kind:"statement".into(),body:"Secret plot.".into(),format:"text".into()});
        add(&mut f, 2, Op::Relate {id:"r1".into(),from:"s".into(),to:"g".into(),label:"part-of".into()});
        add(&mut f, 2, Op::Relate {id:"r2".into(),from:"t".into(),to:"g".into(),label:"part-of".into()});
        add(&mut f, 3, Op::Lens {id:"l1".into(),stuffed:vec!["s".into()],follow:vec!["part-of".into()],blocked:vec!["g".into()]});
        let m = marks(&f, f.lenses.get("l1").unwrap());
        assert_eq!(m["g"], "blocked"); assert_eq!(m["t"], "outside");
        assert_eq!(compile(&f, f.lenses.get("l1").unwrap()), "## garden > statement\n\nTomatoes need sun.");
    }

    // #14: a container's body is its title; its entry is one heading, so the title appears once.
    #[test]
    fn container_entries_are_one_heading_with_their_title_once() {
        let mut f = Fold::default();
        for (id,kind,body) in [("p","project","Bike\nsharing"),("d","functional","Functional"),("s","section","Map"),("a","statement","Docks show bikes.")] {
            add(&mut f, 1, Op::Create {id:id.into(),kind:kind.into(),body:body.into(),format:"text".into()});
        }
        for (id,from,to) in [("r1","d","p"),("r2","s","d"),("r3","a","s")] {
            add(&mut f, 2, Op::Relate {id:id.into(),from:from.into(),to:to.into(),label:"part-of".into()});
        }
        add(&mut f, 3, Op::Lens {id:"l1".into(),stuffed:vec!["p".into(),"d".into(),"s".into(),"a".into()],follow:vec![],blocked:vec![]});
        assert_eq!(compile(&f, f.lenses.get("l1").unwrap()),
            "## Bike sharing\n\n## Bike sharing > Functional\n\n## Bike sharing > Functional > Map\n\n## Bike sharing > Functional > Map > statement\n\nDocks show bikes.");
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
