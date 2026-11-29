# CLAUDE.md

Guidance for Claude Code when working in this repo.

## Project

PiLota: car infotainment system for Raspberry Pi 5 (4 GB), Raspberry Pi OS 64-bit.
Early stage — UI framework and service language are not chosen yet
(see "Open decisions" in docs/ARCHITECTURE.md). Don't assume a stack; ask.

## Rules

- Development happens on a Linux PC; the target is the Pi 5 (arm64). Code must run on both where possible.
- Assume power can be cut at any moment: no unsynced writes to important files.
- Keep RAM and boot time low; justify any heavy dependency.
- Never wire or suggest 12 V directly to a GPIO pin.
- Commits follow Conventional Commits (see CONTRIBUTING.md).
- When a design decision is made, record it in docs/ARCHITECTURE.md.
