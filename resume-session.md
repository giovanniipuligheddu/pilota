# Resume: TomTom map + navigation

Last session: 2026-11-29. Branch `feat/tomtom-navigation` (from detached HEAD `2d93e42`; `main` is older).
Full approved plan: `~/.claude/plans/having-chosen-the-map-sequential-minsky-of-3ee2fe88-a304-4cb0-8b05-a8fb391da251.md`.
Decisions are also recorded in `docs/ARCHITECTURE.md` (Maps, Map key, Position, Navigation, Voice rows).

To resume, tell Claude: *"Read resume-session.md and continue with milestone 2."*

## Where we are

| Milestone | State |
|---|---|
| 0. Commit pending reverse/camera work | ✅ `3182f23 feat(ui): camera popup during reverse` |
| 1. Live map + GPS + key + units | ✅ `74d7473 feat: live TomTom map with GPS position`. Tested in browser at 1024×600 |
| 2. On-screen keyboard, search, route, turn banner, ETA, `drive` sim | ⏭ next |
| 3. Reroute (50 m / 5 s, ≤1 per 10 s) + alternatives (≤3, fastest auto-starts after 10 s) + 5-min traffic refresh | todo |
| 4. Saved places: Home, Work, 10 recents in `/data/places.json` | todo |
| 5. Voice: Piper → `pw-play`, cues at 2 km (>80 km/h) / 500 m / 100 m, mute in settings | todo |

## Decisions (settled with the user via grill-me; don't re-ask)

- Online TomTom (hotspot/4G); an active route keeps guiding on its stored geometry when offline. Offline tiles later.
- Each user's own TomTom key, `/data/tomtom.key` (dev: `daemon/data/tomtom.key`, git-ignored, **already present**).
  Daemon sends it to the UI over `/ws` for tile URLs only.
- Daemon calls Search + Routing (new dep `reqwest` with rustls + json, to be added in M2). UI does tiles only.
- Renderer: plain `maplibre-gl` (v6.20) + TomTom style
  `https://api.tomtom.com/maps/orbis/assets/styles/0.*/style?apiVersion=1&map=basic_street-dark-driving`.
- GPS: USB receiver via gpsd (TCP 2947). Sim commands on daemon stdin.
- Camera: heading-up + tilt + speed-based zoom **while navigating** (M2), north-up otherwise. Pan stops follow; recenter button.
- Own React on-screen keyboard (QWERTY + à è é ì ò ù). It also replaces the plain `<input>` in Settings › Navigation
  (marked `shortcut:` in `ui/src/Settings.tsx`).
- Search: typeahead, 400 ms debounce, ≥3 chars, biased to position, 5 results.
- Layout: overlays on the map. "Where to?" pill top-left; while navigating, turn banner top-left, card bottom-left
  (ETA, distance left, cancel, mute), recenter bottom-right. Dock unchanged.
- Typing allowed while moving (passenger). Units setting (Metric default / Imperial).
- Never resume navigation after a power cut. Start the map from the last position (saved on ignition off).
- Defaults: arrival = within 30 m. On quota/network error, show a short message and keep the old route.
- One Conventional Commit per milestone. Explain Rust changes in plain terms (the maintainer doesn't know Rust).

## M2 plan (from the approved plan)

- `ui/src/Keyboard.tsx` + a search panel (results, Home/Work, recents) opened from the "Where to?" pill.
- `daemon/src/nav.rs`: TomTom fuzzy search (`/search/2/search/{q}.json`, `typeahead=true`, `lat`/`lon`, `limit=5`,
  `language`) and `calculateRoute` (`traffic=true`, `instructionsType=text`, `language=it-IT|en-GB`, `maxAlternatives=2`,
  `routeRepresentation=polyline`). It holds the active route, projects the position onto it (equirectangular, with a
  unit test), and computes next maneuver, distance left and ETA.
- Messages in `daemon/src/msg.rs`: `ClientMsg::{Search{q}, Navigate{lat,lon,name}, PickRoute{i}, CancelNav, ToggleMute}`,
  `ServerMsg::{SearchResults, Routes, Guidance, NavEnded}`. `cargo test` regenerates `ui/src/bindings/`.
- UI draws route lines (GeoJSON source, accent colour), banner and card. In `ui/src/Map.tsx`, heading-up while navigating.
- Sim `drive`: moves the simulated position along the active route.
- Verify: search "Duomo Milano" → pick → `drive` → banner counts down, maneuvers advance, ETA shows, cancel works.

## What exists after M1 (files)

- `daemon/src/gps.rs`: gpsd client + parser (tested). Drops the fix only after a lost connection.
- `daemon/src/tomtom.rs`: key validation (16–64 alphanumerics) + load. M2's search/routing can live here or in `nav.rs`.
- `daemon/src/settings.rs`: generic `load<T>`, `save(&impl Serialize)`, `write_atomic(path, bytes)`. Reuse for places.json.
- `daemon/src/main.rs`: `App` has `position: watch::Receiver<Position>`, `map_key: watch::Sender<Option<String>>`;
  `parse_gps` (tested); `save_map_key`; `run_machine` saves the position on `IgnitionOff`.
- `daemon/src/msg.rs`: `Units`, `Position`, `ServerMsg::{Position, MapKey}`, `ClientMsg::SetMapKey`, `Settings.units`.
- `ui/src/Map.tsx`: MapLibre map, car `Marker`, follow/recenter, no-key and no-GPS notes.
- `ui/src/Settings.tsx`: Navigation (KeyField) and Units categories.

## Gotchas learned (don't repeat them)

- **watch-channel deadlock:** never write `match f(*tx.borrow()) { .. tx.send_replace(..) }` or the `if let` equivalent.
  The read lock lives through the whole match and the write deadlocks the daemon. Bind to a `let` first.
- **MapLibre v6 + Vite:** the worker must be set explicitly
  (`setWorkerUrl` with `maplibre-gl/dist/maplibre-gl-worker.mjs?url`), already done in `Map.tsx`.
- True black: only `background` layers and `source-layer: built_up_areas` fills are set to `#000`.
  Land-use grey between buildings is still TomTom's (accepted; a fully custom style was rejected).
- `.home` has `overflow: clip`. Closed panels sit below the screen and focus used to scroll the page to them.
- Recenter button sits 28 px above the bottom so it doesn't cover TomTom's attribution (it must stay visible).
- The repo isn't rustfmt-clean at HEAD; don't run `cargo fmt` on whole files.
- The `!` shell may be in `daemon/`; use absolute paths when asking the user to run commands.

## Running it for testing

```bash
S=<scratchpad>; mkfifo $S/in
(cd daemon && tail -f $S/in | cargo run -q > $S/daemon.log 2>&1 &)   # stdin via a pipe
echo "ign on" > $S/in; echo "gps 45.4642 9.1900 30 0" > $S/in         # reach Home, place the car in Milan
cd ui && npm run build    # then open http://127.0.0.1:8080 (production build, what the Pi runs)
```
`npm run dev` (port 5173) also works for hot reload. Checks before each commit: `cargo test`,
`cargo clippy -- -D warnings`, `cargo check --target aarch64-unknown-linux-gnu`, `npm run build`.

## Open notes for the user

- The TomTom key was pasted into the chat once; consider regenerating it on developer.tomtom.com, then update `daemon/data/tomtom.key`.
- Real gpsd path untested (no receiver on the PC).
- This file is not committed. Delete it once the work is finished.
