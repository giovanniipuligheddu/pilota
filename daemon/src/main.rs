mod msg;

use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use axum::{response::Response, routing::get, Router};
use msg::ServerMsg;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tower_http::services::ServeDir;

// shortcut: UI path is fixed at compile time to the repo checkout; make it configurable with the install script
const UI_DIR: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../ui/dist");
const ADDR: &str = "127.0.0.1:8080";

#[tokio::main]
async fn main() {
    let app = Router::new()
        .route("/ws", get(ws))
        .fallback_service(ServeDir::new(UI_DIR));

    let listener = tokio::net::TcpListener::bind(ADDR)
        .await
        .unwrap_or_else(|e| panic!("cannot listen on {ADDR}: {e}"));
    println!("PiLota running on http://{ADDR}");
    axum::serve(listener, app).await.expect("server stopped");
}

async fn ws(upgrade: WebSocketUpgrade) -> Response {
    upgrade.on_upgrade(push_clock)
}

/// Sends the current time to one connected UI every second until it disconnects.
async fn push_clock(mut socket: WebSocket) {
    let mut tick = tokio::time::interval(Duration::from_secs(1));
    loop {
        tick.tick().await;
        let unix_ms = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |d| d.as_millis() as u64);
        let json = serde_json::to_string(&ServerMsg::Clock { unix_ms }).expect("serializable");
        if socket.send(Message::text(json)).await.is_err() {
            break; // UI went away
        }
    }
}
