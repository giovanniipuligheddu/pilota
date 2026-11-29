mod msg;
mod settings;
mod state;

use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use axum::extract::State;
use axum::{response::Response, routing::get, Router};
use msg::{ClientMsg, Screen, ServerMsg, Settings};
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
}

/// Where settings live: `PILOTA_DATA`, else `/data` on the car and `daemon/data` during development.
fn data_dir() -> PathBuf {
    let default = if cfg!(debug_assertions) { "data" } else { "/data" };
    PathBuf::from(std::env::var("PILOTA_DATA").unwrap_or_else(|_| default.into()))
}

#[tokio::main]
async fn main() {
    let (events, events_rx) = mpsc::channel(64);
    let (screen_tx, screen) = watch::channel(Screen::Boot);
    tokio::spawn(run_machine(events_rx, screen_tx));
    let (temp_tx, temp) = watch::channel(None);
    read_simulated_inputs(events.clone(), temp_tx);

    let dir = data_dir();
    if let Err(e) = std::fs::create_dir_all(&dir) {
        println!("cannot create data dir {}: {e}", dir.display());
    }
    let settings_file = dir.join("settings.json");
    let (settings, _) = watch::channel(settings::load(&settings_file));
    let (volume, _) = watch::channel(30u8);

    let app = Router::new()
        .route("/ws", get(ws))
        .fallback_service(ServeDir::new(UI_DIR))
        .with_state(App { events, screen, temp, volume, settings, settings_file });

    let listener = tokio::net::TcpListener::bind(ADDR)
        .await
        .unwrap_or_else(|e| panic!("cannot listen on {ADDR}: {e}"));
    println!("PiLota running on http://{ADDR}");
    axum::serve(listener, app).await.expect("server stopped");
}

/// Owns the state machine: applies events, runs its timers, publishes the screen.
async fn run_machine(mut events: mpsc::Receiver<Event>, screen: watch::Sender<Screen>) {
    let mut machine = Machine::new(Instant::now());
    let mut tick = tokio::time::interval(Duration::from_millis(250));
    loop {
        tokio::select! {
            Some(ev) = events.recv() => machine.on(ev, Instant::now()),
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
fn read_simulated_inputs(events: mpsc::Sender<Event>, temp: watch::Sender<Option<f32>>) {
    std::thread::spawn(move || {
        println!("simulate by typing: door | ign on | ign off | rev on | rev off | temp <°C> | temp off");
        for line in std::io::stdin().lines().map_while(Result::ok) {
            let line = line.trim();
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

async fn ws(upgrade: WebSocketUpgrade, State(app): State<App>) -> Response {
    upgrade.on_upgrade(|socket| client(socket, app))
}

/// One connected UI: sends the screen and settings (now and on every change) and the clock;
/// receives touches and settings changes.
async fn client(mut socket: WebSocket, mut app: App) {
    let mut clock = tokio::time::interval(Duration::from_secs(1));
    let mut settings = app.settings.subscribe();
    let mut volume = app.volume.subscribe();
    volume.mark_changed();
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

fn unix_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as u64)
}
