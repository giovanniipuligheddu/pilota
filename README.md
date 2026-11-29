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
- Official 7" touch display (or any DSI/HDMI touch screen)
- 12 V → 5 V / 5 A step-down converter
- microSD (A2 class) or NVMe SSD via M.2 HAT

Full parts list, wiring and power notes: [docs/HARDWARE.md](docs/HARDWARE.md).

## Getting started

Build and install instructions will be added once the first runnable version exists.

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — how the system is put together
- [docs/HARDWARE.md](docs/HARDWARE.md) — parts, wiring, power
- [CONTRIBUTING.md](CONTRIBUTING.md) — how to contribute

## Safety

PiLota is a hobby project. Do not interact with it while driving, and make sure any
installation complies with local laws. It is not certified automotive equipment.

## License

[MIT](LICENSE)
