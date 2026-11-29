# Roadmap

Rough order of work.

## v0.1 — Foundation

- [x] Pick UI stack and language (see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md))
- [x] Runnable skeleton: Rust daemon ⇄ WebSocket ⇄ React UI
- [x] System states BOOT → WELCOME → HOME + REVERSE, idle shutdown logic (inputs simulated)
- [ ] Boot straight into a full-screen UI on the Pi 5 (cage + Chromium)
- [ ] Home screen with app launcher, clock, volume
- [ ] Welcome screen design
- [ ] English + Italian translations
- [ ] Car signal inputs on GPIO (door, ignition, reverse) + wake circuit
- [ ] Real shutdown (`systemctl poweroff`) on idle
- [ ] Read-only root filesystem + writable `/data`
- [ ] Install script for Raspberry Pi OS Lite

## v0.2 — Media

- [ ] Local audio playback (USB / storage)
- [ ] Bluetooth A2DP sink with track metadata (AVRCP)

## v0.3 — Phone

- [ ] Bluetooth hands-free (HFP): answer, reject, dial
- [ ] Contacts and call history (PBAP)

## v0.4 — Vehicle

- [ ] OBD-II over ELM327 (USB/Bluetooth): live gauges, read/clear fault codes
- [ ] Rear camera feed on the REVERSE screen (switching already works)

## v0.5 — Navigation

- [ ] Offline maps (MapLibre) + GPS position
- [ ] Routing

## v1.0

- [ ] Flashable PiLota image

## Later

- [ ] Android Auto / CarPlay as a separate full-screen app (investigate feasibility)
- [ ] FM/DAB radio via SDR
- [ ] OTA updates
