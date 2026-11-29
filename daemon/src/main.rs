mod gps;
mod msg;
mod settings;
mod state;
mod tomtom;

use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use axum::extract::State;
use axum::{response::Response, routing::get, Router};
use msg::{ClientMsg, Position, Screen, ServerMsg, Settings};
use state::{Event, Machine};
use std::path::PathBuf;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tokio::sync::{mpsc, watch};
use tower_http::services::ServeDir;

// shortcut: UI path is fixed at compile time to the repo checkout; make it configurable with the install script
const UI_DIR: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../ui/dist");
const ADDR: &str = "127.0.0.1:8080";

#[derive(Clone)]
struct App {
    events: mpsc::Sender<Event>,
    screen: watch::Receiver<Screen>,
    temp: watch::Receiver<Option<f32>>,
    // shortcut: volume lives in memory only; hand it to PipeWire when the audio module lands
    volume: watch::Sender<u8>,
    settings: watch::Sender<Settings>,
    settings_file: PathBuf,
    position: watch::Receiver<Position>,
    map_key: watch::Sender<Option<String>>,
    key_file: PathBuf,
}

/// Where settings live: `PILOTA_DATA`, else `/data` on the car and `daemon/data` during development.
fn data_dir() -> PathBuf {
    let default = if cfg!(debug_assertions) { "data" } else { "/data" };
    PathBuf::from(std::env::var("PILOTA_DATA").unwrap_or_else(|_| default.into()))
}

#[tokio::main]
async fn main() {
    let dir = data_dir();
    if let Err(e) = std::fs::create_dir_all(&dir) {
        println!("cannot create data dir {}: {e}", dir.display());
    }
    let settings_file = dir.join("settings.json");
    let (settings, _) = watch::channel(settings::load(&settings_file));
    let (volume, _) = watch::channel(30u8);
    let key_file = dir.join("tomtom.key");
    let (map_key, _) = watch::channel(tomtom::load(&key_file));

    // start from where the car was parked, until the GPS has a fix
    let position_file = dir.join("position.json");
    let last = settings::load::<Position>(&position_file);
    let (position_tx, position) = watch::channel(Position { fix: false, ..last });
    tokio::spawn(gps::run(position_tx.clone()));

    let (events, events_rx) = mpsc::channel(64);
    let (screen_tx, screen) = watch::channel(Screen::Boot);
    tokio::spawn(run_machine(events_rx, screen_tx, position.clone(), position_file));
    let (temp_tx, temp) = watch::channel(None);
    read_simulated_inputs(events.clone(), temp_tx, position_tx);

    let app = Router::new()
        .route("/ws", get(ws))
        .fallback_service(ServeDir::new(UI_DIR))
        .with_state(App { events, screen, temp, volume, settings, settings_file, position, map_key, key_file });

    let listener = tokio::net::TcpListener::bind(ADDR)
        .await
        .unwrap_or_else(|e| panic!("cannot listen on {ADDR}: {e}"));
    println!("PiLota running on http://{ADDR}");
    axum::serve(listener, app).await.expect("server stopped");
}

/// Owns the state machine: applies events, runs its timers, publishes the screen.
/// On ignition off it also saves the position, so the next start shows the map where the car is.
async fn run_machine(
    mut events: mpsc::Receiver<Event>,
    screen: watch::Sender<Screen>,
    position: watch::Receiver<Position>,
    position_file: PathBuf,
) {
    let mut machine = Machine::new(Instant::now());
    let mut tick = tokio::time::interval(Duration::from_millis(250));
    loop {
        tokio::select! {
            Some(ev) = events.recv() => {
                let p = *position.borrow();
                if matches!(ev, Event::IgnitionOff) && p.fix {
                    let file = position_file.clone();
                    tokio::task::spawn_blocking(move || {
                        if let Err(e) = settings::save(&file, &p) {
                            println!("cannot save position: {e}");
                        }
                    });
                }
                machine.on(ev, Instant::now());
            }
            _ = tick.tick() => {
                if machine.tick(Instant::now()) {
                    // shortcut: logs only; call systemctl poweroff once the Pi install/systemd step lands
                    println!("idle with ignition off: shutdown requested");
                }
            }
        }
        screen.send_if_modified(|s| {
            let changed = *s != machine.screen();
            *s = machine.screen();
            changed
        });
    }
}

// shortcut: stdin stands in for GPIO and the outside sensor; replace when the wiring and sensor exist
fn read_simulated_inputs(events: mpsc::Sender<Event>, temp: watch::Sender<Option<f32>>, position: watch::Sender<Position>) {
    std::thread::spawn(move || {
        println!("simulate by typing: door | ign on | ign off | rev on | rev off | temp <°C> | temp off");
        println!("                    gps <lat> <lon> [heading°] [km/h] | gps off");
        for line in std::io::stdin().lines().map_while(Result::ok) {
            let line = line.trim();
            if let Some(args) = line.strip_prefix("gps ") {
                let parsed = parse_gps(args, *position.borrow()); // own line: the read lock must end before the write
                match parsed {
                    Some(p) => position.send_replace(p),
                    None => {
                        println!("usage: gps <lat> <lon> [heading°] [km/h] | gps off");
                        continue;
                    }
                };
                continue;
            }
            if let Some(value) = line.strip_prefix("temp ") {
                match value.trim() {
                    "off" => temp.send_replace(None),
                    v => match v.parse::<f32>() {
                        Ok(c) if c.is_finite() => temp.send_replace(Some(c)),
                        _ => {
                            println!("not a temperature: {v:?}");
                            continue;
                        }
                    },
                };
                continue;
            }
            let ev = match line {
                "door" => Event::DoorOpened,
                "ign on" => Event::IgnitionOn,
                "ign off" => Event::IgnitionOff,
                "rev on" => Event::ReverseOn,
                "rev off" => Event::ReverseOff,
                other => {
                    println!("unknown input: {other:?}");
                    continue;
                }
            };
            if events.blocking_send(ev).is_err() {
                break;
            }
        }
    });
}

/// `45.46 9.19 [90] [50]` → a position with a fix; `off` → signal lost, coordinates kept.
fn parse_gps(args: &str, last: Position) -> Option<Position> {
    if args.trim() == "off" {
        return Some(Position { fix: false, ..last });
    }
    let n: Vec<f64> = args.split_whitespace().map(str::parse).collect::<Result<_, _>>().ok()?;
    let (lat, lon) = (*n.first()?, *n.get(1)?);
    if !(-90.0..=90.0).contains(&lat) || !(-180.0..=180.0).contains(&lon) || n.len() > 4 {
        return None;
    }
    let heading = n.get(2).map(|h| h.rem_euclid(360.0) as f32);
    let speed_kmh = n.get(3).map_or(0.0, |s| s.max(0.0) as f32);
    Some(Position { lat, lon, heading, speed_kmh, fix: true })
}

async fn ws(upgrade: WebSocketUpgrade, State(app): State<App>) -> Response {
    upgrade.on_upgrade(|socket| client(socket, app))
}

/// One connected UI: sends the screen and settings (now and on every change) and the clock;
/// receives touches and settings changes.
async fn client(mut socket: WebSocket, mut app: App) {
    let mut clock = tokio::time::interval(Duration::from_secs(1));
    let mut settings = app.settings.subscribe();
    let mut volume = app.volume.subscribe();
    let mut map_key = app.map_key.subscribe();
    volume.mark_changed();
    map_key.mark_changed();
    app.position.mark_changed();
    app.screen.mark_changed(); // so the current screen goes out right away
    app.temp.mark_changed();
    settings.mark_changed();
    loop {
        let msg = tokio::select! {
            _ = clock.tick() => ServerMsg::Clock { unix_ms: unix_ms() },
            changed = app.screen.changed() => {
                if changed.is_err() {
                    break;
                }
                ServerMsg::Screen { screen: *app.screen.borrow_and_update() }
            }
            // `Ok` only: once the simulator's stdin closes the sender is gone, and the branch must go quiet
            Ok(()) = app.temp.changed() => ServerMsg::OutsideTemp { celsius: *app.temp.borrow_and_update() },
            Ok(()) = volume.changed() => ServerMsg::Volume { level: *volume.borrow_and_update() },
            Ok(()) = settings.changed() => ServerMsg::Settings { settings: *settings.borrow_and_update() },
            Ok(()) = app.position.changed() => ServerMsg::Position { position: *app.position.borrow_and_update() },
            Ok(()) = map_key.changed() => ServerMsg::MapKey { key: map_key.borrow_and_update().clone() },
            incoming = socket.recv() => match incoming {
                Some(Ok(Message::Text(text))) => {
                    // malformed messages from the UI are ignored
                    match serde_json::from_str(text.as_str()) {
                        Ok(ClientMsg::Touch) => {
                            let _ = app.events.send(Event::Touch).await;
                        }
                        Ok(ClientMsg::SetSettings { settings: new }) => save_settings(&app, new).await,
                        Ok(ClientMsg::SetVolume { level }) => {
                            app.volume.send_replace(level.min(100));
                        }
                        Ok(ClientMsg::SetMapKey { key }) => save_map_key(&app, key.trim()).await,
                        Err(_) => {}
                    }
                    continue;
                }
                Some(Ok(_)) => continue,
                _ => break, // UI went away
            },
        };
        let json = serde_json::to_string(&msg).expect("serializable");
        if socket.send(Message::text(json)).await.is_err() {
            break;
        }
    }
}

/// Saves to disk, then tells every connected UI. A failed save is logged but still applied,
/// so the screen reacts; it is just lost at the next start.
async fn save_settings(app: &App, new: Settings) {
    let file = app.settings_file.clone();
    match tokio::task::spawn_blocking(move || settings::save(&file, &new)).await {
        Ok(Ok(())) => {}
        Ok(Err(e)) => println!("cannot save settings: {e}"),
        Err(e) => println!("settings save task failed: {e}"),
    }
    app.settings.send_replace(new);
}

/// Saves (or, when empty, removes) the TomTom key. A malformed key is refused and not applied.
async fn save_map_key(app: &App, key: &str) {
    if !key.is_empty() && !tomtom::valid(key) {
        println!("refused malformed TomTom key");
        return;
    }
    let file = app.key_file.clone();
    let bytes = key.as_bytes().to_vec();
    let saved = tokio::task::spawn_blocking(move || {
        if !bytes.is_empty() {
            return settings::write_atomic(&file, &bytes);
        }
        match std::fs::remove_file(&file) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e),
            _ => Ok(()),
        }
    })
    .await;
    match saved {
        Ok(Ok(())) => {}
        Ok(Err(e)) => println!("cannot save TomTom key: {e}"),
        Err(e) => println!("key save task failed: {e}"),
    }
    app.map_key.send_replace((!key.is_empty()).then(|| key.to_string()));
}

fn unix_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as u64)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn gps_command() {
        let last = Position { lat: 1.0, lon: 2.0, ..Default::default() };
        let p = parse_gps("45.46 9.19 -90 50", last).unwrap();
        assert_eq!((p.lat, p.lon, p.heading, p.speed_kmh, p.fix), (45.46, 9.19, Some(270.0), 50.0, true));
        assert_eq!(parse_gps("45 9", last).unwrap().heading, None);
        assert_eq!(parse_gps("off", last).unwrap(), Position { fix: false, ..last });
        assert!(parse_gps("95 9", last).is_none());
        assert!(parse_gps("45", last).is_none());
        assert!(parse_gps("a b", last).is_none());
    }
}
