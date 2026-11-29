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
}

/// UI → daemon.
#[derive(Deserialize, TS, Debug, PartialEq)]
#[serde(tag = "type")]
#[ts(export)]
pub enum ClientMsg {
    Touch,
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
    }
}
