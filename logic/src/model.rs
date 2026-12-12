//! The records of the log, the changes and the folded view (design/TECHNICAL.md section 3).
//! All are JSON in the mod's own storage; the keys are in `store.rs`.

use serde::{Deserialize, Serialize};

/// One thing the person submitted. Never changes once written (F-LOG-2).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Utterance {
    pub seq: u64,
    pub at: u64,
    pub text: String,
}

/// The translation state of one utterance, kept apart from it under its own key: `pending`,
/// `translated`, `asked` or `untranslated` with its cause; the existing fragments its answer is
/// about (F-FOC-4); for an `asked` one, the utterance that answered it; the retries so far.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Status {
    pub utt: u64,
    pub state: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cause: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub touched: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub answered: Option<u64>,
    #[serde(default, skip_serializing_if = "is_zero")]
    pub tries: u32,
}

fn is_zero(n: &u32) -> bool {
    *n == 0
}

/// What caused a change. This slice has only utterances; a gesture is E6's.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Cause {
    pub utt: u64,
}

/// One transformation of the context, citing its cause (F-TRN-2, VB1).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Change {
    pub seq: u64,
    pub cause: Cause,
    pub op: Op,
}

/// The closed op set (TECHNICAL 3). Kinds and labels are free strings.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "op", rename_all = "lowercase", deny_unknown_fields)]
pub enum Op {
    Create {
        id: String,
        kind: String,
        body: String,
        #[serde(default = "text_format")]
        format: String,
    },
    Revise {
        id: String,
        body: String,
    },
    Retract {
        id: String,
    },
    Relate {
        id: String,
        from: String,
        to: String,
        label: String,
    },
    Unrelate {
        id: String,
    },
    Focus {
        ids: Vec<String>,
    },
    Move {
        ordering: String,
        entry: String,
        #[serde(default)]
        after: Option<String>,
    },
    Ask {
        question: String,
        proposals: Vec<serde_json::Value>,
    },
    Preset {
        name: Option<String>,
    },
    Policy {
        lens: String,
        policy: Option<Policy>,
    },
    Lens {
        id: String,
        stuffed: Vec<String>,
        follow: Vec<String>,
        blocked: Vec<String>,
    },
}

fn text_format() -> String {
    "text".into()
}

impl Op {
    /// The op's name as the answer spells it.
    pub fn name(&self) -> &'static str {
        match self {
            Op::Create { .. } => "create",
            Op::Revise { .. } => "revise",
            Op::Retract { .. } => "retract",
            Op::Relate { .. } => "relate",
            Op::Unrelate { .. } => "unrelate",
            Op::Focus { .. } => "focus",
            Op::Move { .. } => "move",
            Op::Ask { .. } => "ask",
            Op::Lens { .. } => "lens",
            Op::Preset { .. } => "preset",
            Op::Policy { .. } => "policy",
        }
    }
}

/// One version of a fragment's body: version n is the n-th `create` or `revise` on its id.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Version {
    pub n: u32,
    pub body: String,
    pub change: u64,
    pub utt: u64,
}

/// A fragment as the fold keeps it, under `f/<id>`.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Fragment {
    pub id: String,
    pub kind: String,
    pub format: String,
    pub versions: Vec<Version>,
    #[serde(default)]
    pub retracted: bool,
}

impl Fragment {
    /// The body of the latest version.
    pub fn body(&self) -> &str {
        self.versions.last().map(|v| v.body.as_str()).unwrap_or("")
    }
}

/// A relation as the fold keeps it, under `r/<id>`.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Relation {
    pub id: String,
    pub from: String,
    pub to: String,
    pub label: String,
    pub change: u64,
    pub utt: u64,
}

/// A named priority order for kinds in a cut (TECHNICAL 6).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Policy { pub name: String, pub slots: Vec<PolicySlot> }
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PolicySlot { pub slot: String, pub kinds: Vec<String> }

/// A saved lens changes through cited utterances, with a separate ordering for its cut.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct LensVersion {
    pub n: u32,
    pub stuffed: Vec<String>,
    pub follow: Vec<String>,
    pub blocked: Vec<String>,
    pub change: u64,
    pub utt: u64,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Lens {
    pub id: String,
    pub versions: Vec<LensVersion>,
    pub removed: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub policy: Option<Policy>,
    #[serde(default)]
    pub ordering: Vec<OrderMove>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct OrderMove {
    pub entry: String,
    pub after: Option<String>,
}

impl Lens {
    pub fn latest(&self) -> &LensVersion { self.versions.last().expect("lens has a version") }
}

/// The index of the folded view, under `view`: which fragments and relations exist, the focus,
/// and the last change folded. The records themselves live under their own keys.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Index {
    pub seq: u64,
    pub fragments: Vec<String>,
    pub relations: Vec<String>,
    pub focus: Vec<String>,
    #[serde(default)]
    pub lenses: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub preset: Option<String>,
    #[serde(default, skip_serializing_if = "std::collections::BTreeMap::is_empty")]
    pub document_order: std::collections::BTreeMap<String, Vec<OrderMove>>,
}

/// The counters and open question, under `head`.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Head {
    /// The last utterance number given.
    pub utt: u64,
    /// The last change number given.
    pub change: u64,
    /// The last fragment number given (ids `f<n>`).
    pub frag: u64,
    /// The last relation number given (ids `r<n>`).
    pub rel: u64,
    #[serde(default)]
    pub lens: u64,
    /// The utterance whose question is open (F-TRN-4), if any.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ask: Option<u64>,
}

/// The whole picture, as the page and the prompt read it.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Snapshot {
    pub log: Vec<LogRow>,
    pub changes: Vec<Change>,
    pub fragments: Vec<Fragment>,
    pub relations: Vec<Relation>,
    pub lenses: Vec<Lens>,
    pub preset: Option<String>,
    pub focus: Vec<String>,
    pub pending: bool,
    /// The utterance whose question is open, if any.
    pub question: Option<u64>,
}

/// One utterance with its status and the changes it caused (F-LOG-3).
#[derive(Clone, Debug, PartialEq)]
pub struct LogRow {
    pub utterance: Utterance,
    pub status: Status,
    pub changes: Vec<u64>,
}
