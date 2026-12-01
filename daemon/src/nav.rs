//! Navigation: TomTom search and routing, and following the car along the active route.
//! The daemon (not the UI) holds the route, so guidance survives a UI reload and keeps going
//! on the stored line when the signal drops.

use crate::msg::{Guidance, Place, Position};
use reqwest::{Client, Url};
use serde::Deserialize;
use serde::de::DeserializeOwned;
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::watch;

/// The route being followed, shared by the UI connections, the guidance task and the simulator.
pub type Active = Option<Arc<Route>>;

const ARRIVED_M: f64 = 30.0;
const EARTH_M: f64 = 6_371_000.0;

#[derive(Debug)]
pub struct Route {
    dest: Place,
    points: Vec<(f64, f64)>, // lat, lon
    along: Vec<f64>,         // metres from the start at each point
    steps: Vec<Step>,
    time_s: f64,
}

/// One maneuver, e.g. a left turn, placed on the route.
#[derive(Debug)]
struct Step {
    offset_m: f64,
    maneuver: String,
    turn_deg: f32,
}

/// TomTom wants a language tag; the UI only knows "it" or "en".
fn language(lang: &str) -> &'static str {
    if lang == "it" { "it-IT" } else { "en-GB" }
}

/// Up to 5 places matching `q` (typeahead), closest to `near` first. `None` when TomTom can't be reached.
pub async fn search(http: &Client, key: &str, q: &str, near: Position, lang: &str) -> Option<Vec<Place>> {
    let mut url = Url::parse("https://api.tomtom.com/search/2/search").expect("valid url");
    url.path_segments_mut().expect("base url").push(&format!("{q}.json")); // push() escapes the query text
    url.query_pairs_mut()
        .append_pair("key", key)
        .append_pair("typeahead", "true")
        .append_pair("limit", "5")
        .append_pair("language", language(lang));
    if near.lat != 0.0 || near.lon != 0.0 {
        url.query_pairs_mut().append_pair("lat", &near.lat.to_string()).append_pair("lon", &near.lon.to_string());
    }
    Some(places(get(http, url).await?))
}

/// The fastest route by car from `from` to `dest`, with live traffic. `None` on any error.
pub async fn route(http: &Client, key: &str, from: Position, dest: Place, lang: &str) -> Option<Route> {
    let path = format!("{},{}:{},{}", from.lat, from.lon, dest.lat, dest.lon);
    let mut url = Url::parse(&format!("https://api.tomtom.com/routing/1/calculateRoute/{path}/json")).ok()?;
    url.query_pairs_mut()
        .append_pair("key", key)
        .append_pair("traffic", "true")
        .append_pair("travelMode", "car")
        .append_pair("instructionsType", "text")
        .append_pair("routeRepresentation", "polyline")
        .append_pair("language", language(lang));
    if let Some(h) = from.heading {
        // start in the direction the car is already going, rather than with a U-turn
        url.query_pairs_mut().append_pair("vehicleHeading", &((h.round() as u32) % 360).to_string());
    }
    Route::from_tomtom(get(http, url).await?, dest)
}

async fn get<T: DeserializeOwned>(http: &Client, url: Url) -> Option<T> {
    let res = async { http.get(url).send().await?.error_for_status()?.json::<T>().await }.await;
    // without_url: the URL holds the key, which must not end up in the log
    res.map_err(|e| println!("TomTom request failed: {}", e.without_url())).ok()
}

// The parts of TomTom's answers we use.

#[derive(Deserialize)]
struct SearchResponse {
    results: Vec<SearchResult>,
}

#[derive(Deserialize)]
struct SearchResult {
    poi: Option<Poi>,
    address: Address,
    position: LatLon,
}

#[derive(Deserialize)]
struct Poi {
    name: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Address {
    #[serde(default)]
    freeform_address: String,
}

#[derive(Deserialize)]
struct LatLon {
    lat: f64,
    lon: f64,
}

#[derive(Deserialize)]
struct RouteResponse {
    routes: Vec<TomRoute>,
}

#[derive(Deserialize)]
struct TomRoute {
    summary: Summary,
    legs: Vec<Leg>,
    guidance: TomGuidance,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Summary {
    travel_time_in_seconds: f64,
}

#[derive(Deserialize)]
struct Leg {
    points: Vec<Point>,
}

#[derive(Deserialize)]
struct Point {
    latitude: f64,
    longitude: f64,
}

#[derive(Deserialize)]
struct TomGuidance {
    instructions: Vec<Instruction>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Instruction {
    point_index: usize,
    #[serde(default)]
    maneuver: String,
    #[serde(default)]
    turn_angle_in_decimal_degrees: f32,
}

fn places(res: SearchResponse) -> Vec<Place> {
    res.results
        .into_iter()
        .map(|r| {
            let (name, address) = match r.poi {
                Some(poi) => (poi.name, r.address.freeform_address),
                None => (r.address.freeform_address, String::new()),
            };
            Place { name, address, lat: r.position.lat, lon: r.position.lon }
        })
        .collect()
}

/// Metres east and north of `o`. Equirectangular: exact enough between nearby points, and cheap.
fn xy(o: (f64, f64), p: (f64, f64)) -> (f64, f64) {
    let k = EARTH_M * std::f64::consts::PI / 180.0;
    ((p.1 - o.1) * k * o.0.to_radians().cos(), (p.0 - o.0) * k)
}

fn dist(a: (f64, f64), b: (f64, f64)) -> f64 {
    let (x, y) = xy(a, b);
    x.hypot(y)
}

impl Route {
    fn from_tomtom(res: RouteResponse, dest: Place) -> Option<Route> {
        let r = res.routes.into_iter().next()?;
        let points: Vec<_> = r.legs.iter().flat_map(|l| &l.points).map(|p| (p.latitude, p.longitude)).collect();
        let mut along = vec![0.0];
        for w in points.windows(2) {
            along.push(along[along.len() - 1] + dist(w[0], w[1]));
        }
        // offsets measured on our own line, so steps and car share one ruler
        let steps: Vec<_> = r
            .guidance
            .instructions
            .into_iter()
            .filter_map(|i| {
                Some(Step {
                    offset_m: *along.get(i.point_index)?,
                    maneuver: i.maneuver,
                    turn_deg: i.turn_angle_in_decimal_degrees,
                })
            })
            .collect();
        (points.len() >= 2 && !steps.is_empty()).then_some(Route { dest, points, along, steps, time_s: r.summary.travel_time_in_seconds })
    }

    /// `[lon, lat]` pairs, the order GeoJSON (and so the map) wants.
    pub fn line(&self) -> Vec<[f64; 2]> {
        self.points.iter().map(|&(lat, lon)| [lon, lat]).collect()
    }

    /// Where a point falls on the route: (metres from the start, metres off the line).
    // shortcut: global nearest segment, can jump where a route passes the same road twice; search forward from the last match if seen
    pub fn project(&self, lat: f64, lon: f64) -> (f64, f64) {
        let mut best = (0.0, f64::INFINITY);
        for (i, w) in self.points.windows(2).enumerate() {
            let (bx, by) = xy(w[0], w[1]);
            let (px, py) = xy(w[0], (lat, lon));
            let len2 = bx * bx + by * by;
            let t = if len2 > 0.0 { ((px * bx + py * by) / len2).clamp(0.0, 1.0) } else { 0.0 };
            let off = (px - t * bx).hypot(py - t * by);
            if off < best.1 {
                best = (self.along[i] + t * len2.sqrt(), off);
            }
        }
        best
    }

    /// The point `along_m` metres from the start (clamped to the route) and the road's heading there.
    pub fn point_at(&self, along_m: f64) -> (f64, f64, f32) {
        let i = self.along.partition_point(|&a| a <= along_m).clamp(1, self.points.len() - 1);
        let (a, b) = (self.points[i - 1], self.points[i]);
        let seg = self.along[i] - self.along[i - 1];
        let t = if seg > 0.0 { ((along_m - self.along[i - 1]) / seg).clamp(0.0, 1.0) } else { 0.0 };
        let (x, y) = xy(a, b);
        let heading = x.atan2(y).to_degrees().rem_euclid(360.0) as f32;
        (a.0 + t * (b.0 - a.0), a.1 + t * (b.1 - a.1), heading)
    }

    /// The next maneuver and what is left; `None` once the car is within 30 m of the destination.
    pub fn guidance(&self, p: Position) -> Option<Guidance> {
        if dist(*self.points.last()?, (p.lat, p.lon)) <= ARRIVED_M {
            return None;
        }
        let (along, _) = self.project(p.lat, p.lon);
        let length = self.along[self.along.len() - 1];
        // move on 10 m before a maneuver, so GPS jitter just after it can't bring it back
        let step = self.steps.iter().find(|s| s.offset_m > along + 10.0).or(self.steps.last())?;
        let left = length - along;
        Some(Guidance {
            maneuver: step.maneuver.clone(),
            turn_deg: step.turn_deg,
            to_maneuver_m: (step.offset_m - along).max(0.0) as f32,
            left_m: left as f32,
            // shortcut: assumes an even speed along the route; interpolate instruction times if the ETA drifts on mixed routes
            left_s: (self.time_s * left / length.max(1.0)) as f32,
            progress: (along / length.max(1.0)) as f32,
            dest: self.dest.clone(),
        })
    }
}

/// Recomputes guidance whenever the car moves or the route changes; ends the route on arrival.
pub async fn follow(mut position: watch::Receiver<Position>, route: watch::Sender<Active>, guidance: watch::Sender<Option<Guidance>>) {
    let mut active = route.subscribe();
    loop {
        tokio::select! {
            changed = position.changed() => if changed.is_err() { return },
            _ = active.changed() => {} // can't fail: `route` lives as long as this task
        }
        let p = *position.borrow_and_update();
        let r = active.borrow_and_update().clone(); // own line: the read lock must end before the writes below
        let g = r.as_deref().and_then(|r| r.guidance(p));
        if r.is_some() && g.is_none() {
            route.send_replace(None); // arrived
        }
        guidance.send_if_modified(|old| {
            let changed = *old != g;
            *old = g;
            changed
        });
    }
}

/// Simulator: once a second, moves the car along the active route at `speed` km/h (0 = stopped).
pub async fn drive(speed: watch::Receiver<f32>, route: watch::Receiver<Active>, position: watch::Sender<Position>) {
    let mut tick = tokio::time::interval(Duration::from_secs(1));
    loop {
        tick.tick().await;
        let kmh = *speed.borrow();
        let r = route.borrow().clone();
        let Some(r) = r.filter(|_| kmh > 0.0) else { continue };
        let p = *position.borrow(); // own line: the read lock must end before the write
        let (along, _) = r.project(p.lat, p.lon);
        let (lat, lon, heading) = r.point_at(along + kmh as f64 / 3.6);
        position.send_replace(Position { lat, lon, heading: Some(heading), speed_kmh: kmh, fix: true });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // an L: 786 m east, then 1112 m north
    const ROUTE: &str = r#"{"routes":[{"summary":{"lengthInMeters":1898,"travelTimeInSeconds":190},
        "legs":[{"points":[{"latitude":45.0,"longitude":9.0},{"latitude":45.0,"longitude":9.01},{"latitude":45.01,"longitude":9.01}]}],
        "guidance":{"instructions":[
            {"pointIndex":0,"maneuver":"DEPART","message":"Leave"},
            {"pointIndex":1,"maneuver":"TURN_LEFT","message":"Turn left","turnAngleInDecimalDegrees":-90},
            {"pointIndex":2,"maneuver":"ARRIVE","message":"Arrive"}]}}]}"#;
    const M_PER_DEG: f64 = 111_194.93; // north–south
    const M_PER_DEG_LON: f64 = 78_626.4; // east–west at 45°

    fn dest() -> Place {
        Place { name: "Duomo".into(), address: "Piazza del Duomo".into(), lat: 45.01, lon: 9.01 }
    }

    fn route() -> Route {
        Route::from_tomtom(serde_json::from_str(ROUTE).unwrap(), dest()).unwrap()
    }

    fn at(lat: f64, lon: f64) -> Position {
        Position { lat, lon, fix: true, ..Default::default() }
    }

    #[test]
    fn projects_and_walks_the_line() {
        let r = route();
        let east = r.along[1];
        assert!((east - 786.3).abs() < 1.0);
        assert_eq!(r.line()[2], [9.01, 45.01]);

        // 20 m south of the first leg's middle
        let (along, off) = r.project(45.0 - 20.0 / M_PER_DEG, 9.005);
        assert!((along - east / 2.0).abs() < 1.0 && (off - 20.0).abs() < 0.1);

        assert_eq!(r.point_at(0.0), (45.0, 9.0, 90.0));
        let (lat, lon, heading) = r.point_at(east + 100.0);
        assert!((lat - (45.0 + 100.0 / M_PER_DEG)).abs() < 1e-6 && (lon - 9.01).abs() < 1e-9 && heading == 0.0);
        assert!((r.point_at(1e9).0 - 45.01).abs() < 1e-9); // past the end: stays at the end
    }

    #[test]
    fn guides_to_the_next_turn_and_arrives() {
        let r = route();
        let g = r.guidance(at(45.0, 9.005)).unwrap();
        assert_eq!((g.maneuver.as_str(), g.turn_deg, &g.dest), ("TURN_LEFT", -90.0, &dest()));
        assert!((g.to_maneuver_m - 393.1).abs() < 1.0);
        assert!((g.left_m - 1505.1).abs() < 1.0);
        assert!((g.left_s - 190.0 * 1505.1 / 1898.2).abs() < 0.5);
        assert!((g.progress - 393.1 / 1898.2).abs() < 0.001);

        // 5 m before the turn the banner already shows what comes after it
        assert_eq!(r.guidance(at(45.0, 9.01 - 5.0 / M_PER_DEG_LON)).unwrap().maneuver, "ARRIVE");
        assert!(r.guidance(at(45.01 - 20.0 / M_PER_DEG, 9.01)).is_none()); // 20 m from the end: arrived
    }

    #[test]
    fn rejects_unusable_routes() {
        assert!(Route::from_tomtom(serde_json::from_str(r#"{"routes":[]}"#).unwrap(), dest()).is_none());
        let no_steps = ROUTE.replace(r#""pointIndex":0"#, r#""pointIndex":9"#).replace(r#""pointIndex":1"#, r#""pointIndex":9"#).replace(r#""pointIndex":2"#, r#""pointIndex":9"#);
        assert!(Route::from_tomtom(serde_json::from_str(&no_steps).unwrap(), dest()).is_none());
    }

    #[test]
    fn reads_search_results() {
        let json = r#"{"results":[
            {"poi":{"name":"Duomo di Milano"},"address":{"freeformAddress":"Piazza del Duomo, Milano"},"position":{"lat":45.464,"lon":9.19}},
            {"address":{"freeformAddress":"Via Roma 1, Torino"},"position":{"lat":45.07,"lon":7.68}}]}"#;
        let p = places(serde_json::from_str(json).unwrap());
        assert_eq!((p[0].name.as_str(), p[0].address.as_str(), p[0].lat), ("Duomo di Milano", "Piazza del Duomo, Milano", 45.464));
        assert_eq!((p[1].name.as_str(), p[1].address.as_str()), ("Via Roma 1, Torino", ""));
    }
}
