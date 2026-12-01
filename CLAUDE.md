# CLAUDE.md

Guidance for Claude Code when working in this repo.

## Project

PiLota: car infotainment system for Raspberry Pi 5 (4 GB), Raspberry Pi OS Lite 64-bit.
Decisions and reasons: docs/ARCHITECTURE.md. Claude writes most of the code; the maintainer
knows React but not Rust, so explain Rust changes in plain terms.

## Layout

- `daemon/` — Rust crate `pilota`: serves `ui/dist` and the `/ws` WebSocket on 127.0.0.1:8080.
  `src/msg.rs` holds every UI⇄daemon message; `cargo test` regenerates `ui/src/bindings/`.
- `ui/` — Vite + React + TypeScript, plain CSS. All user-facing text lives in `src/i18n/{en,it}.json`.

## Commands

- Daemon: `cd daemon && cargo run` (type `door`, `ign on/off`, `rev on/off`, `temp 12.5`/`temp off`, `gps <lat> <lon>`, `drive [km/h]`/`drive off` to simulate the car) · `cargo test` · `cargo clippy -- -D warnings`
- Pi check: `cargo check --target aarch64-unknown-linux-gnu` (needs `gcc-aarch64-linux-gnu`: the TLS crate compiles C)
- UI: `cd ui && npm run dev` (proxies /ws to the daemon) · `npm run build`

## Rules

- Develop on PC with simulated hardware; code must also run on the Pi (arm64).
- Power can be cut at any moment: write only under `/data`, atomically.
- Layout must work from 1024×600 up; touch targets large.
- No user-facing string outside the translation files; add every key to both en and it.
- Keep RAM and boot time low; justify any new dependency.
- Never wire or suggest 12 V directly to a GPIO pin.
- Commits follow Conventional Commits (see CONTRIBUTING.md).
