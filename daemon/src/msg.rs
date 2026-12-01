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

/// Colour of the top bar, the dock and every pop-up; the map stays dark.
#[derive(Serialize, Deserialize, TS, Debug, Clone, Copy, PartialEq, Default)]
#[ts(export)]
pub enum Theme {
    #[default]
    Dark,
    Light,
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

/// How distances and speeds are shown and spoken.
#[derive(Serialize, Deserialize, TS, Debug, Clone, Copy, PartialEq, Default)]
#[ts(export)]
pub enum Units {
    #[default]
    Metric,
    Imperial,
}

/// Where the car is. `fix: false` means no GPS signal yet: the coordinates are the last known ones.
#[derive(Serialize, Deserialize, TS, Debug, Clone, Copy, PartialEq, Default)]
#[ts(export)]
pub struct Position {
    pub lat: f64,
    pub lon: f64,
    /// Degrees clockwise from north; `None` when standing still or unknown.
    pub heading: Option<f32>,
    pub speed_kmh: f32,
    pub fix: bool,
}

/// A search result. `name` is the place's own name, or its address when it has none (then `address` is empty).
#[derive(Serialize, Deserialize, TS, Debug, Clone, PartialEq)]
#[ts(export)]
pub struct Place {
    pub name: String,
    pub address: String,
    pub lat: f64,
    pub lon: f64,
}

/// What to do next on the active route.
#[derive(Serialize, TS, Debug, Clone, PartialEq)]
#[ts(export)]
pub struct Guidance {
    /// TomTom's maneuver code, e.g. `TURN_LEFT`, `ARRIVE`.
    pub maneuver: String,
    /// −180…180, negative = left, for the arrow.
    pub turn_deg: f32,
    pub to_maneuver_m: f32,
    pub left_m: f32,
    pub left_s: f32,
    /// Share of the route already driven, 0…1.
    pub progress: f32,
    pub dest: Place,
}

/// One of the routes offered before a trip starts.
#[derive(Serialize, TS, Debug, Clone, PartialEq)]
#[ts(export)]
pub struct Choice {
    /// `[lon, lat]` pairs, like `Route`.
    pub line: Vec<[f64; 2]>,
    pub time_s: f32,
    pub length_m: f32,
}

/// User preferences, saved by the daemon in the data dir.
/// `serde(default)`: a file saved by an older version, missing newer fields, still loads.
#[derive(Serialize, Deserialize, TS, Debug, Clone, Copy, PartialEq)]
#[serde(default)]
#[ts(export)]
pub struct Settings {
    pub theme: Theme,
    pub clock_24h: bool,
    pub date_format: DateFormat,
    pub units: Units,
}

impl Default for Settings {
    fn default() -> Self {
        Settings { theme: Theme::Dark, clock_24h: true, date_format: DateFormat::Dmy, units: Units::Metric }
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
    Position {
        position: Position,
    },
    /// The user's TomTom key, for map tile URLs only; `None` until one is set.
    MapKey {
        key: Option<String>,
    },
    /// Answer to `Search`, only to the UI that asked. `None`: TomTom could not be reached.
    SearchResults {
        q: String,
        places: Option<Vec<Place>>,
    },
    /// The active route as `[lon, lat]` pairs (GeoJSON order); `None` when not navigating.
    Route {
        line: Option<Vec<[f64; 2]>>,
    },
    Guidance {
        guidance: Option<Guidance>,
    },
    /// Routes to choose from, fastest first (it starts on its own after 10 s); empty when there is no choice to make.
    Preview {
        dest: Option<Place>,
        routes: Vec<Choice>,
    },
    /// A route (new trip or reroute) could not be calculated; any previous route stays active.
    RouteFailed,
}

/// UI → daemon.
#[derive(Deserialize, TS, Debug, PartialEq)]
#[serde(tag = "type")]
#[ts(export)]
pub enum ClientMsg {
    Touch,
    SetSettings { settings: Settings },
    SetVolume { level: u8 },
    /// An empty key removes the saved one.
    SetMapKey { key: String },
    /// `lang` is the UI language, `"it"` or `"en"`.
    Search { q: String, lang: String },
    Navigate { place: Place, lang: String },
    /// Starts route `i` of the last `Preview`.
    PickRoute { i: u8 },
    /// Ends the trip, or drops the preview.
    CancelNav,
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
        let json = r#"{"type":"SetSettings","settings":{"theme":"Light","clock_24h":false,"date_format":"Ymd","units":"Imperial"}}"#;
        let msg: ClientMsg = serde_json::from_str(json).unwrap();
        let settings = Settings { theme: Theme::Light, clock_24h: false, date_format: DateFormat::Ymd, units: Units::Imperial };
        assert_eq!(msg, ClientMsg::SetSettings { settings });
        let json = serde_json::to_string(&ServerMsg::OutsideTemp { celsius: None }).unwrap();
        assert_eq!(json, r#"{"type":"OutsideTemp","celsius":null}"#);
        let msg: ClientMsg = serde_json::from_str(r#"{"type":"SetVolume","level":42}"#).unwrap();
        assert_eq!(msg, ClientMsg::SetVolume { level: 42 });
        // out of u8 range is rejected rather than wrapped
        assert!(serde_json::from_str::<ClientMsg>(r#"{"type":"SetVolume","level":300}"#).is_err());
        let msg: ClientMsg = serde_json::from_str(r#"{"type":"Search","q":"duomo","lang":"it"}"#).unwrap();
        assert_eq!(msg, ClientMsg::Search { q: "duomo".into(), lang: "it".into() });
        let json = r#"{"type":"Navigate","place":{"name":"Duomo","address":"","lat":45.5,"lon":9.2},"lang":"en"}"#;
        let place = Place { name: "Duomo".into(), address: String::new(), lat: 45.5, lon: 9.2 };
        assert_eq!(serde_json::from_str::<ClientMsg>(json).unwrap(), ClientMsg::Navigate { place, lang: "en".into() });
        let json = serde_json::to_string(&ServerMsg::Route { line: Some(vec![[9.2, 45.5]]) }).unwrap();
        assert_eq!(json, r#"{"type":"Route","line":[[9.2,45.5]]}"#);
        assert_eq!(serde_json::from_str::<ClientMsg>(r#"{"type":"PickRoute","i":2}"#).unwrap(), ClientMsg::PickRoute { i: 2 });
        let json = serde_json::to_string(&ServerMsg::Preview { dest: None, routes: vec![] }).unwrap();
        assert_eq!(json, r#"{"type":"Preview","dest":null,"routes":[]}"#);
    }

    #[test]
    fn old_settings_file_keeps_its_values() {
        // saved before the theme replaced the accent colours: the stale field is ignored
        let old: Settings = serde_json::from_str(r#"{"accent":"Cobalt","clock_24h":false}"#).unwrap();
        assert_eq!(old, Settings { clock_24h: false, ..Settings::default() });
    }
}
