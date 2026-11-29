# Roadmap

Rough order of work.

## v0.1 — Foundation

- [ ] Pick UI stack and language (see open decisions in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md))
- [ ] Boot straight into a full-screen UI shell on the Pi 5
- [ ] Home screen with app launcher, clock, volume
- [ ] Ignition-sense safe shutdown

## v0.2 — Media

- [ ] Local audio playback (USB / storage)
- [ ] Bluetooth A2DP sink with track metadata (AVRCP)

## v0.3 — Phone

- [ ] Bluetooth hands-free (HFP): answer, reject, dial
- [ ] Contacts and call history (PBAP)

## v0.4 — Vehicle

- [ ] OBD-II over ELM327 (USB/Bluetooth): live gauges, read/clear fault codes
- [ ] Reverse camera auto-switch on reverse-gear signal

## v0.5 — Navigation

- [ ] Offline maps + GPS position
- [ ] Routing

## Later

- [ ] Android Auto / CarPlay (investigate feasibility)
- [ ] FM/DAB radio via SDR
- [ ] OTA updates
- [ ] Read-only root filesystem
