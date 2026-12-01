# Resume: TomTom map + navigation

Last session: 2026-12-01. Branch `feat/tomtom-navigation` (from detached HEAD `2d93e42`; `main` is older), 4 commits ahead of origin.
Full approved plan: `~/.claude/plans/having-chosen-the-map-sequential-minsky-of-3ee2fe88-a304-4cb0-8b05-a8fb391da251.md`.
Done plans: M2 `~/.claude/plans/starry-questing-lollipop-of-89887cf5-d5b9-4156-9cb2-6c3175305e5a.md`,
M3 `~/.claude/plans/leggi-resume-session-md-redigi-memoized-rainbow-of-ed80c692-ff0c-4813-a0cf-b808c411fe95.md`.
Decisions are also recorded in `docs/ARCHITECTURE.md` (Maps, Map key, Position, Navigation, Voice rows).

To resume, tell Claude: *"Read resume-session.md and continue with milestone 4."*

## Where we are

| Milestone | State |
|---|---|
| 0. Commit pending reverse/camera work | ✅ `3182f23 feat(ui): camera popup during reverse` |
| 1. Live map + GPS + key + units | ✅ `74d7473 feat: live TomTom map with GPS position`. Tested in browser at 1024×600 |
| — puck marker | ✅ `96e40e5 style(ui): gauge-style car puck on the map` |
| 2. On-screen keyboard, search, route, turn banner, ETA, `drive` sim | ✅ `bb27119 feat: search, route and turn-by-turn guidance`. Tested in browser at 1024×600 |
| — Tesla-style guidance + Dark/Light theme (accents removed) | ✅ `00fa92b feat: Tesla-style guidance and dark/light theme` |
| 3. Reroute (50 m / 5 s, ≤1 per 10 s, backoff) + preview of ≤3 routes (fastest auto-starts after 10 s) + 5-min traffic refresh | ✅ `c9c7349 feat: reroute, route choices and traffic refresh`. Tested in browser at 1024×600 (preview, pick, auto-start, cancel, light theme, reroute, backoff, traffic refresh) |
| 4. Saved places: Home, Work, 10 recents in `/data/places.json` | ⏭ next |
| 5. Voice: Piper → `pw-play`, cues at 2 km (>80 km/h) / 500 m / 100 m, mute in settings. Also the card's mute button (moved here from M2) | todo |

## M4 scope (from the full plan)

- `places.json`: Home, Work + the last 10 recents (no duplicates), written atomically and only when they change (`settings::save`).
- "Set as Home/Work" on search results and on the preview card (`Preview` in `ui/src/Guidance.tsx`); Home/Work/recents shown in
  the search panel before typing. Not settled yet: where exactly the Home/Work buttons go; ask before building.
- Check: set Home, restart the daemon → still there; recents capped at 10.

## Decisions (settled with the user; don't re-ask)

- Online TomTom (hotspot/4G); an active route keeps guiding on its stored geometry when offline. Offline tiles later.
- Each user's own TomTom key, `/data/tomtom.key` (dev: `daemon/data/tomtom.key`, git-ignored, **already present**).
  Daemon sends it to the UI over `/ws` for tile URLs only.
- Daemon calls Search + Routing (`reqwest`, rustls + json). UI does tiles only.
- Renderer: plain `maplibre-gl` (v6.20) + TomTom style
  `https://api.tomtom.com/maps/orbis/assets/styles/0.*/style?apiVersion=1&map=basic_street-dark-driving`.
- GPS: USB receiver via gpsd (TCP 2947). Sim commands on daemon stdin.
- Camera: heading-up + tilt + speed-based zoom while navigating, north-up otherwise. Pan stops follow; recenter button.
  A preview frames all its routes; when nothing is on offer any more the map goes back to the car at street zoom.
- Own React on-screen keyboard (QWERTY + à è é ì ò ù). It also replaces the plain `<input>` in Settings › Navigation
  (marked `shortcut:` in `ui/src/Settings.tsx`).
- Search: typeahead, 400 ms debounce, ≥3 chars, biased to position, 5 results.
- Layout (Tesla-style): "Where to?" pill top-left (hidden while navigating or previewing). While navigating: a small square turn
  box top-left (arrow + distance) and a trip card centred above the dock (ETA, time/distance left, destination, blue progress
  bar, "Termina"); it slides right for Settings and left for other pop-ups (not the camera). Recenter bottom-right. Dock unchanged.
- Preview (M3): card top-left, one row per route (time · distance, "+N min" against the fastest, nothing when equal), tap a row
  to start it, "Annulla" below; the fastest row's bar fills over 10 s. Fastest line blue, others grey (`--route-alt`), no labels.
- Traffic refresh (M3): every 5 min the route is replaced, silently, by the fastest from the car (it may change road).
- Look: no accent colours. Dark/Light theme (`Settings.theme`) for top bar, dock, pop-ups and map overlays; the map stays
  dark; routes + progress bar are the only colour.
- Typing allowed while moving (passenger). Units setting (Metric default / Imperial).
- Never resume navigation after a power cut. Start the map from the last position (saved on ignition off).
- Defaults: arrival = within 30 m. On quota/network error, show a short message and keep the old route
  (a failed traffic refresh stays quiet).
- One Conventional Commit per milestone. Explain Rust changes in plain terms (the maintainer doesn't know Rust).

## Code map (hooks for M4–M5)

- `daemon/src/nav.rs`:
  - `search(..)` and `routes(http, key, from, dest: &Place, lang, alternatives) -> Option<Vec<Route>>`, fastest first;
    `None` on any error (logged without the key).
  - `Route`: `dest`, `lang` (UI language, for reroutes and M5 voice), `driven_m` (progress survives reroutes), `project`,
    `point_at`, `guidance`, `choice()`, `dest()`. Route time is spread evenly (`shortcut:`).
  - `Preview = Vec<Arc<Route>>`; `start(preview, route, i, if_first)` moves a preview route to active atomically; `AUTO_START` (10 s).
  - Tasks: `follow` (guidance + arrival within 30 m), `reroute` (1 s tick, `Timers::due` → `Ask::OffRoute | Ask::Traffic`,
    unit-tested; logs `routing: off route | traffic`), `drive` sim.
  - M5: the "recalculated" cue = an `OffRoute` success in `reroute`. `Step` no longer keeps TomTom's `message`: add it back
    (the request still uses `instructionsType=text`).
- `daemon/src/main.rs`: `App.{route, preview, route_failed (u32 counter: bump it to show the note on every UI), guidance, http,
  position, map_key}`. Per-client `reply` mpsc only for `SearchResults`. `navigate()` fills the preview (logs `routing: preview`)
  and auto-starts route 0. `CancelNav`: drops the preview if there is one, otherwise ends the trip.
  `run_machine` saves the position on `IgnitionOff`.
- `daemon/src/msg.rs`: `ClientMsg::{Search{q,lang}, Navigate{place,lang}, PickRoute{i}, CancelNav, SetMapKey, ..}`,
  `ServerMsg::{SearchResults, Route{line}, Preview{dest, routes: Vec<Choice>}, Guidance, RouteFailed, Position, MapKey, ..}`.
- `daemon/src/settings.rs`: generic `load<T>`, `save(&impl Serialize)`, `write_atomic`. Reuse for places.json.
- `daemon/src/gps.rs` (gpsd client, tested), `daemon/src/tomtom.rs` (key validation + load).
- UI: `Search.tsx` (a `Panel`, popup id `'search'`), `Keyboard.tsx`, `Guidance.tsx` (turn box, trip card, `Preview`; `Intl`
  formatting of distance/duration), `Map.tsx` (layers `pilota-alts` under `pilota-route`), `Settings.tsx` (Navigation key, Units).
  M5's mute button goes on the trip card.

## Gotchas learned (don't repeat them)

- **watch-channel deadlock:** never write `match f(*tx.borrow()) { .. tx.send_replace(..) }` or the `if let` equivalent.
  The read lock lives through the whole match and the write deadlocks the daemon. Bind to a `let` first, or do read+write
  inside one `send_if_modified` closure.
- **MapLibre v6 + Vite:** the worker must be set explicitly (`setWorkerUrl`), already done in `Map.tsx`.
- True black: only `background` layers and `source-layer: built_up_areas` fills are set to `#000` (custom style rejected).
- `.home` has `overflow: clip`. Closed panels sit below the screen and focus used to scroll the page to them.
- Recenter button sits 28 px above the bottom so it doesn't cover TomTom's attribution (it must stay visible).
- `.stage` has `isolation: isolate` and `.map` has `z-index: 0`, so MapLibre's controls stay under the panels and overlays.
- Light theme = one `[data-theme='Light'] :is(...)` rule; a new floating surface must be added to that list.
- Keyboard keys are `type="button"` (they sit inside the key `<form>`); `.key-form > button` styles only the form's own buttons.
- The repo isn't rustfmt-clean at HEAD; don't run `cargo fmt` on whole files.
- The `!` shell may be in `daemon/`; use absolute paths when asking the user to run commands.
- Claude may not kill processes it didn't start: if an old daemon holds port 8080, ask the user for `! pkill -f target/debug/pilota`.
- **`pkill -f <pattern>` inside a Bash call kills that very shell** when the pattern is in its own command line (exit 144).
  Stop own processes by PID: `pgrep -x pilota`, and `pgrep -f "^tail -f $S/in$"` for the pipe.
- Browser viewport for 1024×600: the window size needed varies (seen 1024×743, 1048×768; once the window stayed at 901 px
  wide until resized again). Always check `innerWidth/innerHeight`.
- Quick UI tests: open a second WebSocket from `javascript_tool` and send `Navigate`/`PickRoute`/`CancelNav` directly
  (previews are broadcast, so the page shows them); faster than typing in the search panel.
- `drive` snaps the car back onto the route every second: send `drive off` before a `gps` jump to test off-route.
- A `gps` point in the sea routes through ferries (Genoa → Monza came back as 2019 km); use it only to test the backoff.
- The Pi check needs `gcc-aarch64-linux-gnu` (installed on this PC).

## Running it for testing

```bash
S=<scratchpad>; mkfifo $S/in
(cd daemon && tail -f $S/in | cargo run -q > $S/daemon.log 2>&1 &)   # stdin via a pipe
echo "ign on" > $S/in; echo "gps 45.4642 9.1900 30 0" > $S/in         # reach Home, place the car in Milan (Duomo)
cd ui && npm run build    # then open http://127.0.0.1:8080 (production build, what the Pi runs)
```
`npm run dev` (port 5173) also works for hot reload. Checks before each commit: `cargo test`,
`cargo clippy -- -D warnings`, `cargo check --target aarch64-unknown-linux-gnu`, `npm run build`.
Useful test destination: Monza, Villa Reale (45.5845, 9.2744) gives 3 routes from the Duomo.

## Open notes for the user

- The TomTom key was pasted into the chat once; consider regenerating it on developer.tomtom.com, then update `daemon/data/tomtom.key`.
- Real gpsd path untested (no receiver on the PC).
- Not tested: reroute with no network (only the unit test covers the quiet traffic failure).
- Once (2026-12-01, 16:28–16:33) an active route ended with nothing in the daemon log, and the 5-min refresh never came.
  Not reproduced in two later runs (one got its refresh at exactly 5 min). Only `CancelNav` or arrival end a route, so a tap on
  "Termina" in the open Chrome window is the likely cause; watch for it.
- A leftover `tail -f .../01986f52-.../scratchpad/in` (pid 8085) from an earlier session was still running; harmless, `! kill 8085` to clear it.
- This file is updated with each milestone; this update is not committed yet. Delete the file once the work is finished.
