# PiLota

An open-source car infotainment system for the **Raspberry Pi 5 (4 GB)**.

> **Status:** early planning. Nothing runs yet. See [ROADMAP.md](ROADMAP.md).

## Goals

- Boot fast and survive being powered off abruptly (it lives in a car).
- A touch-first UI that a driver can use at a glance.
- Run fully offline; online features are optional extras.
- Fit comfortably in 4 GB of RAM.

## Planned features

| Area | Feature |
|------|---------|
| Media | Local music/video playback, Bluetooth A2DP audio streaming |
| Phone | Bluetooth hands-free calling (HFP), contacts |
| Navigation | Offline maps with GPS |
| Vehicle | OBD-II live data and fault codes, reverse camera |
| System | Ignition-aware safe shutdown, day/night themes, OTA updates |

Final scope is tracked in [ROADMAP.md](ROADMAP.md).

## Hardware

Minimum target:

- Raspberry Pi 5, 4 GB
- Touch screen, 1024×600 or larger (DSI or HDMI)
- 12 V → 5 V / 5 A step-down converter
- microSD (A2 class) or NVMe SSD via M.2 HAT

Full parts list, wiring and power notes: [docs/HARDWARE.md](docs/HARDWARE.md).

## Getting started

PiLota is a React UI ([ui/](ui/)) served by a Rust program ([daemon/](daemon/)).
Development happens on a PC; hardware is simulated.

Requirements: [Rust](https://rustup.rs) and Node.js 20+.

```sh
# build the UI once, then run the daemon, which serves it
cd ui && npm install && npm run build && cd ..
cd daemon && cargo run
# open http://127.0.0.1:8080, then type door / ign on / ign off / rev on / rev off / temp 12.5 / temp off
# in the daemon terminal to simulate the car
```

For live UI reloading, keep `cargo run` going and run `npm run dev` in `ui/`
(open the URL Vite prints).

Installing on the Pi: coming in v0.1.

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — how the system is put together
- [docs/HARDWARE.md](docs/HARDWARE.md) — parts, wiring, power
- [CONTRIBUTING.md](CONTRIBUTING.md) — how to contribute

## Safety

PiLota is a hobby project. Do not interact with it while driving, and make sure any
installation complies with local laws. It is not certified automotive equipment.

## License

[MIT](LICENSE)
