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

/// How the date is written: day/month/year, month/day/year or year-month-day.
#[derive(Serialize, Deserialize, TS, Debug, Clone, Copy, PartialEq, Default)]
#[ts(export)]
pub enum DateFormat {
    #[default]
    Dmy,
    Mdy,
    Ymd,
}

/// User preferences, saved by the daemon in the data dir.
/// `serde(default)`: a file saved by an older version, missing newer fields, still loads.
#[derive(Serialize, Deserialize, TS, Debug, Clone, Copy, PartialEq)]
#[serde(default)]
#[ts(export)]
pub struct Settings {
    pub accent: Accent,
    pub clock_24h: bool,
    pub date_format: DateFormat,
}

impl Default for Settings {
    fn default() -> Self {
        Settings { accent: Accent::Amber, clock_24h: true, date_format: DateFormat::Dmy }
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
    /// Outside temperature; `None` while unknown.
    OutsideTemp {
        celsius: Option<f32>,
    },
    /// Audio volume, 0–100.
    Volume {
        level: u8,
    },
}

/// UI → daemon.
#[derive(Deserialize, TS, Debug, PartialEq)]
#[serde(tag = "type")]
#[ts(export)]
pub enum ClientMsg {
    Touch,
    SetSettings { settings: Settings },
    SetVolume { level: u8 },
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
        let json = r#"{"type":"SetSettings","settings":{"accent":"Sage","clock_24h":false,"date_format":"Ymd"}}"#;
        let msg: ClientMsg = serde_json::from_str(json).unwrap();
        let settings = Settings { accent: Accent::Sage, clock_24h: false, date_format: DateFormat::Ymd };
        assert_eq!(msg, ClientMsg::SetSettings { settings });
        let json = serde_json::to_string(&ServerMsg::OutsideTemp { celsius: None }).unwrap();
        assert_eq!(json, r#"{"type":"OutsideTemp","celsius":null}"#);
        let msg: ClientMsg = serde_json::from_str(r#"{"type":"SetVolume","level":42}"#).unwrap();
        assert_eq!(msg, ClientMsg::SetVolume { level: 42 });
        // out of u8 range is rejected rather than wrapped
        assert!(serde_json::from_str::<ClientMsg>(r#"{"type":"SetVolume","level":300}"#).is_err());
    }

    #[test]
    fn old_settings_file_keeps_its_values() {
        let old: Settings = serde_json::from_str(r#"{"accent":"Cobalt","clock_24h":false}"#).unwrap();
        assert_eq!(old, Settings { accent: Accent::Cobalt, clock_24h: false, date_format: DateFormat::Dmy });
    }
}
