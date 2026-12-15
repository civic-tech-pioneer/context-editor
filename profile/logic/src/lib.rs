//! Offers the context editor's one agent profile: Claude, one turn, no tools.
wit_bindgen::generate!({ world: "context-editor-profile-mod", path: "../wit", generate_all });

use exports::mods::agent::offers::{Guest, OfferedProfile};

/// The profile document (agentic-harness TECHNICAL 9.2). No `tools` key: absent means no tools (4.1).
const PROFILE: &str = r#"{"backend":"claude","max-turns":1}"#;

struct Mod;
export!(Mod);

impl Guest for Mod {
    async fn profiles() -> Result<Vec<OfferedProfile>, watane::host::refusal::Code> {
        Ok(vec![OfferedProfile {
            name: "context-editor".into(),
            description: "Claude for the context editor: one turn, no tools".into(),
            profile: PROFILE.into(),
        }])
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ac1_profile_document_stays_toolless() {
        let doc: serde_json::Value = serde_json::from_str(PROFILE).unwrap();
        let obj = doc.as_object().unwrap();
        assert!(obj["backend"].is_string());
        assert_eq!(obj["max-turns"], 1);
        for k in ["tools", "allow", "workspace", "skills", "subagents"] {
            assert!(!obj.contains_key(k), "{k}");
        }
    }
}
