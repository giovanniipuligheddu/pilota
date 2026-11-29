# Architecture

> Draft. Sections marked **Open** are not decided yet.

## Overview

```
┌──────────────────────────────────────────────┐
│                  UI shell                    │  full-screen, touch
│  Home · Media · Phone · Nav · Vehicle · Set  │
└──────────────────────┬───────────────────────┘
                       │ IPC (Open: D-Bus / WebSocket / in-process)
┌──────────────────────┴───────────────────────┐
│                  Services                    │
│  media   bluetooth   obd   gps   power       │
└──────────────────────┬───────────────────────┘
                       │
┌──────────────────────┴───────────────────────┐
│  Raspberry Pi OS (64-bit, Bookworm or later) │
│  PipeWire · BlueZ · gpsd · systemd           │
└──────────────────────────────────────────────┘
```

The UI only draws; each service owns one piece of hardware or one domain and can be
restarted on its own without taking the UI down.

## Platform

- **OS:** Raspberry Pi OS Lite 64-bit, no desktop environment.
- **Display:** the UI runs directly on DRM/KMS or under a minimal Wayland compositor (cage).
- **Audio:** PipeWire (handles Bluetooth audio via its BlueZ integration).
- **Bluetooth:** BlueZ over D-Bus.
- **GPS:** gpsd.
- **Process supervision:** systemd units, one per service.

## Open decisions

| Decision | Candidates | Notes |
|----------|-----------|-------|
| UI framework | Qt 6 / QML, Flutter (flutter-pi), Web UI (Chromium kiosk) | Qt/QML is the usual choice for embedded; a web UI is quicker to iterate but heavier on RAM |
| Service language | Python, C++, Rust, Go | Python is quickest for prototyping; watch startup time |
| IPC | D-Bus, WebSocket/JSON, in-process | D-Bus fits BlueZ/systemd naturally |
| Maps | Navit, OSM tiles + custom renderer, MapLibre | Must work offline |
| Storage | microSD, NVMe | NVMe is much faster and more robust |

Record each decision here (with a one-line reason) once it is made.

## Constraints

- **Abrupt power loss is normal.** Write as little as possible, sync settings atomically,
  and aim for a read-only root filesystem.
- **Boot time matters.** Target: UI visible in under 15 s from power-on.
- **4 GB RAM.** Keep the whole system well under ~2.5 GB resident to leave headroom.
- **Heat.** A car interior can exceed 60 °C; the Pi 5 needs active cooling.
