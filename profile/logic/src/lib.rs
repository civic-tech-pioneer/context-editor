//! Offers the context editor's one agent profile: Claude, one turn, no tools.
wit_bindgen::generate!({ world: "context-editor-profile-mod", path: "../wit", generate_all });

use exports::mods::agent::offers::{Guest, OfferedProfile};

/// The profile document (agentic-harness TECHNICAL 9.2). No `tools` key: absent means no tools (4.1).
const PROFILE: &str = r#"{"backend":"claude","max-turns":1}"#;

struct Mod;
export!(Mod);

impl Guest for Mod {
    fn profiles() -> Vec<OfferedProfile> {
        vec![OfferedProfile {
            name: "context-editor".into(),
            description: "Claude for the context editor: one turn, no tools".into(),
            profile: PROFILE.into(),
        }]
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ac1_offers_one_toolless_profile() {
        let offers = Mod::profiles();
        assert_eq!(offers.len(), 1);
        assert_eq!(offers[0].name, "context-editor");
        assert!(offers[0].description.contains("no tools"));
        let doc: serde_json::Value = serde_json::from_str(&offers[0].profile).unwrap();
        let obj = doc.as_object().unwrap();
        assert!(obj["backend"].is_string());
        assert_eq!(obj["max-turns"], 1);
        for k in ["tools", "allow", "workspace", "skills", "subagents"] {
            assert!(!obj.contains_key(k), "{k}");
        }
    }
}
