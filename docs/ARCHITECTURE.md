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

REVERSE: shown on top of any state while reverse is engaged.
```

- **BOOT**: the Pi woke because the car was unlocked; nobody has opened a door yet.
- **WELCOME**: a door opened. Ends on a touch, after 10 s, or when ignition comes on.
- **HOME**: the normal screen. Never goes back to WELCOME.
- **REVERSE** is an overlay: the chain above keeps running underneath. Leaving reverse returns
  to wherever the chain is now (e.g. if ignition came on or WELCOME timed out while reversing,
  it returns to HOME). Touches on the camera view are ignored.
- **Idle shutdown**: ignition off and no input for 5 minutes → clean shutdown. Any input resets
  the timer; ignition ON stops it.

## Decisions

| Topic | Decision | Why |
|-------|----------|-----|
| UI | React + Vite + TypeScript, plain CSS, no component library | Maintainer knows React; web has the best offline maps (MapLibre); car controls are custom anyway |
| UI runtime | Chromium in kiosk mode inside the `cage` Wayland compositor | Fastest browser engine on the Pi; ~400 MB RAM, ~4 s start |
| Services | One Rust program with internal modules | Low RAM, single binary, one thing to build and deploy |
| UI ⇄ services | JSON over WebSocket, types generated with `ts-rs` | Simple, debuggable in browser devtools, types can't drift |
| Android Auto / CarPlay | Later add-on, separate full-screen app | Large, moving target; should not shape the main UI |
| Screen | Resolution-independent layout; smallest target 1024×600 | End users pick their own screen; production panel is 1024×720 |
| Storage | NVMe primary, microSD supported | NVMe is faster and sturdier; microSD keeps the entry cost low |
| Filesystem | Read-only root + writable `/data` partition from v0.1 | Power is cut without warning; microSD corrupts easily |
| Look | Geist, true black, hairlines, one accent the user picks (saved in `/data/settings.json`); Reverse is always amber | Calm at night, reads as an instrument; reverse must look the same every time |
| Languages | English + Italian from v0.1, text in translation files | Retrofitting translations touches every screen |
| Development | On a PC with simulated hardware; Rust cross-checked for arm64 | Fast iteration without the car |
| Install | Script on Raspberry Pi OS Lite; flashable image at v1.0 | Script is quick to change while things move |

## Constraints

- **Abrupt power loss is normal.** Only write under `/data`, write files atomically
  (write temp file, fsync, rename), and keep writes rare.
- **Boot time matters.** Target: UI visible in under 15 s from power-on.
- **4 GB RAM.** Keep the whole system well under ~2.5 GB resident to leave headroom.
- **Heat.** A car interior can exceed 60 °C; the Pi 5 needs active cooling.
