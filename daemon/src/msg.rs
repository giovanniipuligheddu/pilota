//! Every message exchanged between the daemon and the UI.
//! `cargo test` regenerates the matching TypeScript in ui/src/bindings/.

use serde::{Deserialize, Serialize};
use ts_rs::TS;

#[derive(Serialize, TS, Debug, Clone, Copy, PartialEq)]
#[ts(export)]
pub enum Screen {
    Boot,
    Welcome,
    Home,
    Reverse,
}

/// Accent colours the user can pick; the UI maps each to a tuned hue.
#[derive(Serialize, Deserialize, TS, Debug, Clone, Copy, PartialEq, Default)]
#[ts(export)]
pub enum Accent {
    #[default]
    Amber,
    Ice,
    Red,
    Sage,
    Cobalt,
}

/// User preferences, saved by the daemon in the data dir.
#[derive(Serialize, Deserialize, TS, Debug, Clone, Copy, PartialEq)]
#[ts(export)]
pub struct Settings {
    pub accent: Accent,
    pub clock_24h: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Settings { accent: Accent::Amber, clock_24h: true }
    }
}

/// Daemon → UI. Serialized as `{"type": "<Variant>", ...fields}`.
#[derive(Serialize, TS)]
#[serde(tag = "type")]
#[ts(export)]
pub enum ServerMsg {
    Clock {
        // JSON numbers are safe up to 2^53; milliseconds since 1970 fit easily
        #[ts(type = "number")]
        unix_ms: u64,
    },
    Screen {
        screen: Screen,
    },
    Settings {
        settings: Settings,
    },
}

/// UI → daemon.
#[derive(Deserialize, TS, Debug, PartialEq)]
#[serde(tag = "type")]
#[ts(export)]
pub enum ClientMsg {
    Touch,
    SetSettings { settings: Settings },
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn json_shapes() {
        let json = serde_json::to_string(&ServerMsg::Clock { unix_ms: 5 }).unwrap();
        assert_eq!(json, r#"{"type":"Clock","unix_ms":5}"#);
        let json = serde_json::to_string(&ServerMsg::Screen { screen: Screen::Welcome }).unwrap();
        assert_eq!(json, r#"{"type":"Screen","screen":"Welcome"}"#);
        let msg: ClientMsg = serde_json::from_str(r#"{"type":"Touch"}"#).unwrap();
        assert_eq!(msg, ClientMsg::Touch);
        let msg: ClientMsg =
            serde_json::from_str(r#"{"type":"SetSettings","settings":{"accent":"Sage","clock_24h":false}}"#)
                .unwrap();
        let settings = Settings { accent: Accent::Sage, clock_24h: false };
        assert_eq!(msg, ClientMsg::SetSettings { settings });
    }
}
