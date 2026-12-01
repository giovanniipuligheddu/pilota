# Resume: TomTom map + navigation

Last session: 2026-12-01. Branch `feat/tomtom-navigation` (from detached HEAD `2d93e42`; `main` is older).
Full approved plan: `~/.claude/plans/having-chosen-the-map-sequential-minsky-of-3ee2fe88-a304-4cb0-8b05-a8fb391da251.md`.
M2 plan (done): `~/.claude/plans/starry-questing-lollipop-of-89887cf5-d5b9-4156-9cb2-6c3175305e5a.md`.
Decisions are also recorded in `docs/ARCHITECTURE.md` (Maps, Map key, Position, Navigation, Voice rows).

M3 plan (done): `~/.claude/plans/leggi-resume-session-md-redigi-memoized-rainbow-of-ed80c692-ff0c-4813-a0cf-b808c411fe95.md`.

To resume, tell Claude: *"Read resume-session.md and continue with milestone 4."*

## Where we are

| Milestone | State |
|---|---|
| 0. Commit pending reverse/camera work | ✅ `3182f23 feat(ui): camera popup during reverse` |
| 1. Live map + GPS + key + units | ✅ `74d7473 feat: live TomTom map with GPS position`. Tested in browser at 1024×600 |
| — puck marker | ✅ `96e40e5 style(ui): gauge-style car puck on the map` |
| 2. On-screen keyboard, search, route, turn banner, ETA, `drive` sim | ✅ `bb27119 feat: search, route and turn-by-turn guidance`. Tested in browser at 1024×600 |
| — Tesla-style guidance + Dark/Light theme (accents removed) | ✅ `00fa92b feat: Tesla-style guidance and dark/light theme` |
| 3. Reroute (50 m / 5 s, ≤1 per 10 s, backoff) + preview of ≤3 routes (fastest auto-starts after 10 s) + 5-min traffic refresh | ✅ `feat: reroute, route choices and traffic refresh`. Tested in browser at 1024×600 |
| 4. Saved places: Home, Work, 10 recents in `/data/places.json` | ⏭ next |
| 5. Voice: Piper → `pw-play`, cues at 2 km (>80 km/h) / 500 m / 100 m, mute in settings. Also the card's mute button (moved here from M2) | todo |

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
- Layout (Tesla-style, revised 2026-12-01): "Where to?" pill top-left. While navigating: a small square turn box top-left
  (arrow + distance only) and a trip card centred above the dock (ETA, time/distance left, destination, blue progress bar,
  "Termina"). The card slides right for Settings and left for other pop-ups (not the camera); the map button never hides it.
  Recenter bottom-right. Dock unchanged.
- Look: no accent colours. Dark/Light theme (`Settings.theme`) for top bar, dock, pop-ups and map overlays; the map stays
  dark; route + progress bar are the only colour (`--route`, blue).
- Typing allowed while moving (passenger). Units setting (Metric default / Imperial).
- Never resume navigation after a power cut. Start the map from the last position (saved on ignition off).
- Defaults: arrival = within 30 m. On quota/network error, show a short message and keep the old route.
- One Conventional Commit per milestone. Explain Rust changes in plain terms (the maintainer doesn't know Rust).

## What M3 built (hooks for M4–M5)

- Settled with the user: preview = left card, one row per route, tap to start; fastest line blue, others grey (`--route-alt`), no
  labels. The 5-min traffic refresh replaces the route with the fastest from the car (may change road), silently.
- `nav::routes(.., dest: &Place, lang, alternatives)` → fastest first. `Route` now has `lang` (UI language, M5 voice can use it)
  and `driven_m` (progress survives reroutes). `Route::choice()`, `Route::dest()`.
- `App.preview: watch::Sender<nav::Preview>` (daemon-held, like the route); `nav::start(preview, route, i, if_first)` starts one;
  `navigate()` fills the preview and auto-starts route 0 after `nav::AUTO_START`. M4's "Set as Home/Work" on the preview goes on the card
  (`Preview` in `ui/src/Guidance.tsx`).
- `nav::reroute` task: 1 s tick, `Timers::due` (unit-tested) → `Ask::OffRoute | Ask::Traffic`. M5's "recalculated" cue = an
  `OffRoute` success there. Logs `routing: preview | off route | traffic` per request.
- `App.route_failed: watch::Sender<u32>`: bump it to show the "couldn't calculate" note on every UI (`RouteFailed` is no longer a reply).
- Messages: `ServerMsg::Preview { dest, routes: Vec<Choice> }`, `ClientMsg::PickRoute { i }`; `CancelNav` also drops the preview.

## What M2 built (hooks for M3–M5)

- `daemon/src/nav.rs`: `search`, `route(.., dest: Place, ..)` (TomTom; `None` on any error, logged without the key), `Route` with
  `project(lat, lon) -> (along_m, off_m)` (M3's off-route check can use `off_m`), `point_at`, `guidance`, the
  `follow` task (guidance + arrival within 30 m) and the `drive` sim task. Route time is spread evenly (`shortcut:`).
- `daemon/src/main.rs`: `App.route: watch::Sender<nav::Active>` (the active route, shared), `App.guidance`,
  `App.http` (one reqwest client). Per-client `reply` mpsc for answers to one UI. `navigate()` keeps the old route on failure
  and replies `RouteFailed`; M3's reroute can reuse it (lang has to be stored with the route then).
- Messages: `ClientMsg::{Search{q,lang}, Navigate{place,lang}, CancelNav}`, `ServerMsg::{SearchResults{q,places}, Route{line},
  Guidance{guidance}, RouteFailed}`. `Guidance` carries `progress` and `dest: Place`. `lang` comes from the UI (`"it"`/`"en"`).
- `Step` no longer keeps TomTom's `message` (nothing showed it): M5 voice must add it back (request still uses `instructionsType=text`).
- UI: `Keyboard.tsx`, `Search.tsx` (a `Panel`, popup id `'search'`), `Guidance.tsx` (turn box + trip card with `side`,
  `Intl` unit formatting), `Map.tsx` (route layer `pilota-route` coloured from `--route`, heading-up/tilt/speed zoom while
  `line` is set). M5's mute button goes on the trip card.

## What exists from M1 (files)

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
- Claude may not kill processes it didn't start: if an old daemon holds port 8080, ask the user for `! pkill -f target/debug/pilota`.
- Browser test at 1024×600: resize the Chrome window to 1024×743 (the window size includes the browser's own bars).
- `.stage` has `isolation: isolate` and `.map` has `z-index: 0`, so MapLibre's controls stay under the panels and overlays.
- Light theme = one `[data-theme='Light'] :is(...)` rule redefining the colour variables on each surface; a new floating
  surface must be added to that list.
- Browser window size for a 1024×600 viewport varies by Chrome window (seen 1024×743 and 1048×768): check `innerWidth/innerHeight`.
- Keyboard keys are `type="button"` (they sit inside the key `<form>`); `.key-form > button` styles only the form's own buttons.
- The Pi check needs `gcc-aarch64-linux-gnu` (installed on this PC).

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
- Not tested: reroute with no network (only the unit test covers the quiet traffic failure).
- Once (2026-12-01, 16:28–16:33) an active route ended with nothing in the daemon log, and the 5-min refresh never came.
  Not reproduced in two later runs (one got its refresh at exactly 5 min). Only `CancelNav` or arrival end a route, so a tap on
  "Termina" in the open Chrome window is the likely cause; watch for it.
- This file is committed with each milestone. Delete it once the work is finished.
