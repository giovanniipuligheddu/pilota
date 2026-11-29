mod msg;
mod state;

use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use axum::extract::State;
use axum::{response::Response, routing::get, Router};
use msg::{ClientMsg, Screen, ServerMsg};
use state::{Event, Machine};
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
}

#[tokio::main]
async fn main() {
    let (events, events_rx) = mpsc::channel(64);
    let (screen_tx, screen) = watch::channel(Screen::Boot);
    tokio::spawn(run_machine(events_rx, screen_tx));
    read_simulated_inputs(events.clone());

    let app = Router::new()
        .route("/ws", get(ws))
        .fallback_service(ServeDir::new(UI_DIR))
        .with_state(App { events, screen });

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

// shortcut: stdin stands in for GPIO, replace when the wiring exists
fn read_simulated_inputs(events: mpsc::Sender<Event>) {
    std::thread::spawn(move || {
        println!("simulate by typing: door | ign on | ign off | rev on | rev off");
        for line in std::io::stdin().lines().map_while(Result::ok) {
            let ev = match line.trim() {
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

/// One connected UI: sends the screen (now and on every change) and the clock; receives touches.
async fn client(mut socket: WebSocket, mut app: App) {
    let mut clock = tokio::time::interval(Duration::from_secs(1));
    app.screen.mark_changed(); // so the current screen goes out right away
    loop {
        let msg = tokio::select! {
            _ = clock.tick() => ServerMsg::Clock { unix_ms: unix_ms() },
            changed = app.screen.changed() => {
                if changed.is_err() {
                    break;
                }
                ServerMsg::Screen { screen: *app.screen.borrow_and_update() }
            }
            incoming = socket.recv() => match incoming {
                Some(Ok(Message::Text(text))) => {
                    // malformed messages from the UI are ignored
                    if let Ok(ClientMsg::Touch) = serde_json::from_str(text.as_str()) {
                        let _ = app.events.send(Event::Touch).await;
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

fn unix_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as u64)
}
