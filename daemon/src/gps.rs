//! Position from gpsd, the standard Linux GPS service: it talks to the USB receiver and sends
//! JSON lines on TCP port 2947. We ask it to "watch" and read the TPV (position) reports.

use crate::msg::Position;
use serde::Deserialize;
use std::time::Duration;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::net::TcpStream;
use tokio::sync::watch;

const GPSD: &str = "127.0.0.1:2947";

/// One gpsd report; only the fields we use. Missing ones (no fix yet) stay `None`.
#[derive(Deserialize)]
struct Tpv {
    class: String,
    #[serde(default)]
    mode: u8, // 0/1 = no fix, 2 = 2D, 3 = 3D
    lat: Option<f64>,
    lon: Option<f64>,
    track: Option<f32>, // degrees from north
    speed: Option<f32>, // m/s
}

/// Runs for ever: connects to gpsd, publishes every position, reconnects if gpsd goes away.
/// Without gpsd (on the PC) it just keeps retrying quietly; the stdin `gps` command stands in.
pub async fn run(position: watch::Sender<Position>) {
    let mut warned = false;
    loop {
        if let Err(e) = read(&position).await
            && !warned
        {
            println!("gpsd not available ({e}); retrying every 5 s");
            warned = true;
        }
        tokio::time::sleep(Duration::from_secs(5)).await;
    }
}

async fn read(position: &watch::Sender<Position>) -> std::io::Result<()> {
    let mut stream = TcpStream::connect(GPSD).await?;
    stream.write_all(b"?WATCH={\"enable\":true,\"json\":true}\n").await?;
    let mut lines = BufReader::new(stream).lines();
    let result = async {
        while let Some(line) = lines.next_line().await? {
            let parsed = parse(&line, *position.borrow()); // own line: the read lock must end before the write
            if let Some(p) = parsed {
                position.send_replace(p);
            }
        }
        Ok(())
    }
    .await;
    // gpsd went away while connected: keep the coordinates, drop the fix
    position.send_if_modified(|p| std::mem::replace(&mut p.fix, false));
    result
}

/// Turns a gpsd line into a position; `None` for other report types or garbage.
fn parse(line: &str, last: Position) -> Option<Position> {
    let tpv: Tpv = serde_json::from_str(line).ok()?;
    if tpv.class != "TPV" {
        return None;
    }
    match (tpv.mode >= 2, tpv.lat, tpv.lon) {
        (true, Some(lat), Some(lon)) => {
            let speed_kmh = tpv.speed.unwrap_or(0.0) * 3.6;
            // below walking pace the GPS heading is noise
            let heading = if speed_kmh > 3.0 { tpv.track } else { None };
            Some(Position { lat, lon, heading, speed_kmh, fix: true })
        }
        _ => Some(Position { fix: false, ..last }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_gpsd_reports() {
        let last = Position { lat: 1.0, lon: 2.0, ..Default::default() };
        let line = r#"{"class":"TPV","mode":3,"lat":45.46,"lon":9.19,"track":90.5,"speed":10.0}"#;
        let p = parse(line, last).unwrap();
        assert_eq!((p.lat, p.lon, p.heading, p.fix), (45.46, 9.19, Some(90.5), true));
        assert!((p.speed_kmh - 36.0).abs() < 0.01);

        // no fix: keep the last coordinates
        let p = parse(r#"{"class":"TPV","mode":1}"#, last).unwrap();
        assert_eq!((p.lat, p.lon, p.fix), (1.0, 2.0, false));

        // standing still: no heading
        let line = r#"{"class":"TPV","mode":2,"lat":1,"lon":2,"track":200,"speed":0.2}"#;
        assert_eq!(parse(line, last).unwrap().heading, None);

        assert!(parse(r#"{"class":"SKY"}"#, last).is_none());
        assert!(parse("garbage", last).is_none());
    }
}
