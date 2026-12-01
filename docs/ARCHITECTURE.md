# Architecture

## Overview

```
┌──────────────────────────────────────────────┐
│  UI — React, full-screen Chromium in cage    │  touch, 1024×600 and up
└──────────────────────┬───────────────────────┘
                       │ WebSocket /ws (JSON)
┌──────────────────────┴───────────────────────┐
│  pilota — one Rust program                   │
│  serves the UI · modules: media, bluetooth,  │
│  power, vehicle, gps                         │
└──────────────────────┬───────────────────────┘
                       │
┌──────────────────────┴───────────────────────┐
│  Raspberry Pi OS Lite 64-bit                 │
│  PipeWire · BlueZ · gpsd · systemd           │
└──────────────────────────────────────────────┘
```

The UI only draws. The Rust program owns all hardware and state, and pushes updates to the UI
over the WebSocket. Message types are defined once in Rust and generated into TypeScript.

## System states

The daemon owns the state (`daemon/src/state.rs`); the UI shows it and reports touches.

```
BOOT ──door opens──▶ WELCOME ──touch / 10 s / ignition ON──▶ HOME
  └──────────────── ignition ON ────────────────────────────────▲

REVERSE: from any state goes to HOME and keeps the camera up while reverse is engaged.
```

- **BOOT**: the Pi woke because the car was unlocked; nobody has opened a door yet.
- **WELCOME**: a door opened. Ends on a touch, after 10 s, or when ignition comes on.
- **HOME**: the normal screen. Never goes back to WELCOME.
- **REVERSE** never switches screen: it is HOME with the camera popup forced up, over the whole
  stage and above the popups already open, and it cannot be pulled down. The footer still works: a popup
  opened during reverse goes over the camera (closing it shows the camera again). Engaged from BOOT/WELCOME it moves to HOME (reversing means
  the car is running). On release the camera goes down, unless it was already open, and the
  popups underneath are exactly as they were.
- **Idle shutdown**: ignition off and no input for 5 minutes → clean shutdown. Any input resets
  the timer; ignition ON stops it.

## Decisions

| Topic | Decision | Why |
|-------|----------|-----|
| UI | React + Vite + TypeScript, plain CSS, no component library | Maintainer knows React; web has the best vector maps (MapLibre); car controls are custom anyway |
| Maps | `maplibre-gl` drawing TomTom's dark driving style, online; ground forced to true black | TomTom gives traffic-aware routing and good European data; MapLibre is the engine TomTom's own SDK wraps, without its extra weight. Offline tiles: later |
| Map key | Each user's own TomTom key in `/data/tomtom.key` (Settings › Navigation or copied in); the daemon hands it to the UI for tile URLs | Free tier per key (50k tiles + 2.5k routing/search requests a day); a key built into the app would be shared and readable |
| Position | gpsd (USB receiver), read by the daemon on TCP 2947; last position saved on ignition off | gpsd handles receivers and reconnects; no extra crate. The map starts where the car was parked |
| Navigation | The daemon calls TomTom Search and Routing, offers up to 3 routes (the fastest starts after 10 s), keeps the active route, reroutes when off it (50 m for 5 s; requests ≥10 s apart, backing off to 5 min while the car can't get back on it) and refreshes it every 5 min with traffic, which may switch to a faster road; the UI only draws | Survives a UI reload; guidance keeps running on the stored route when the signal drops; the backoff keeps a parked or lost car from using up the daily quota. Needs `reqwest` (rustls) |
| Voice | Piper (local neural TTS) run by the daemon, played through PipeWire | Natural it/en voices, works offline, real-time on a Pi 5 |
| UI runtime | Chromium in kiosk mode inside the `cage` Wayland compositor | Fastest browser engine on the Pi; ~400 MB RAM, ~4 s start |
| Services | One Rust program with internal modules | Low RAM, single binary, one thing to build and deploy |
| UI ⇄ services | JSON over WebSocket, types generated with `ts-rs` | Simple, debuggable in browser devtools, types can't drift |
| Android Auto / CarPlay | Later add-on, separate full-screen app | Large, moving target; should not shape the main UI |
| Screen | Resolution-independent layout; smallest target 1024×600 | End users pick their own screen; production panel is 1024×720 |
| Storage | NVMe primary, microSD supported | NVMe is faster and sturdier; microSD keeps the entry cost low |
| Filesystem | Read-only root + writable `/data` partition from v0.1 | Power is cut without warning; microSD corrupts easily |
| Look | Geist, true black, hairlines, monochrome; a Dark (default) or Light theme for the top bar, dock and pop-ups (saved in `/data/settings.json`); the map stays dark, the route is the only colour (blue). Guidance laid out like Tesla's | Calm at night, reads as an instrument; light surfaces for bright days |
| Languages | English + Italian from v0.1, text in translation files | Retrofitting translations touches every screen |
| Development | On a PC with simulated hardware; Rust cross-checked for arm64 | Fast iteration without the car |
| Install | Script on Raspberry Pi OS Lite; flashable image at v1.0 | Script is quick to change while things move |

## Constraints

- **Abrupt power loss is normal.** Only write under `/data`, write files atomically
  (write temp file, fsync, rename), and keep writes rare.
- **Boot time matters.** Target: UI visible in under 15 s from power-on.
- **4 GB RAM.** Keep the whole system well under ~2.5 GB resident to leave headroom.
- **Heat.** A car interior can exceed 60 °C; the Pi 5 needs active cooling.
