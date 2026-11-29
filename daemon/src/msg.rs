//! Every message exchanged between the daemon and the UI.
//! `cargo test` regenerates the matching TypeScript in ui/src/bindings/.

use serde::Serialize;
use ts_rs::TS;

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
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clock_json_shape() {
        let json = serde_json::to_string(&ServerMsg::Clock { unix_ms: 5 }).unwrap();
        assert_eq!(json, r#"{"type":"Clock","unix_ms":5}"#);
    }
}
