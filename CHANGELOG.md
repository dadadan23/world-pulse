# Changelog

All notable changes to world-pulse are documented in this file.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).

---

## [Unreleased]

## [0.4.0] - 2026-12-28

Linux only (`.AppImage` and `.deb`).

**Known limits:**

- Weather, headlines and wildfires need API keys, and the installed app has no screen for entering
  them (#593). Set `OPENWEATHER_API_KEY`, `NEWSAPI_KEY` and `FIRMS_MAP_KEY` in the environment that
  starts the app.
- Wildfires have not been run against live NASA data yet.
- The map has a dark straight line across the Sahara that is not a border (#592).

### Added

- Baselines mode (key 7): the last 24 hours of earthquakes, Kp index and volcano alerts against
  the median day of the past 30, with a learning state until there is enough history
  (#400, #401, #402, #403, #404). `BASELINE_WINDOW_DAYS` changes the window
- Display quality setting: Auto, Full or Lite, with the detected display and the current quality
  level (#449)
- Critical event alerts: an event of severity 7 or higher dims the panels, turns the globe to it
  and holds for 45 seconds, then puts everything back. On by default; settings change the
  threshold and hold time, turn it off, and run a drill (#395, #396, #397)
- Scenes: Ambient, Analyst, Cinema and Storm each switch a whole set of modes, from the Mode Deck or
  with Q, W, E and R (#381, #382)
- Showtime: after 30 seconds without input the display cycles through the scenes, one every 8
  seconds. Any input stops it and restores the previous modes. On by default; settings change the
  times or turn it off, and Space starts and stops it by hand (#383)
- Hold a mode's key or chip to preview it; it reverts on release (#379, #380)
- Turning a mode on or off names it on screen, and turning one on closes the chip's brackets and
  glitches the globe for a moment. Reduced motion keeps only the message (#376, #378)
- The Mode Deck shrinks to a strip of LEDs after 6 seconds without input (#375)
- Space Wx mode (key 8): the Kp index with its storm level, solar wind speed over 24 hours, the
  direction of the magnetic field and the X-ray flare class, from NOAA. Old readings are marked as
  stale. Off by default (#412, #413)
- The globe starts at the viewer's location, or in their time zone when that is not available, and
  turns to the featured event after 15 seconds (#559)
- Historical sites take turns on the globe, six at a time. Ones that were featured or opened leave
  first, and ones related to live events come first where possible (#559)
- The foot of Settings shows the running version. A build that is not a release also shows its branch,
  commit, commit time and whether app files were edited since (#578)
- Success measures report on pull requests and releases, which says what was not measured (#563)
- Fires mode (key 9): heat detections of the last 24 hours from NASA FIRMS as amber squares, grouped
  by area and sized by power, with details on click. Needs a free key, `FIRMS_MAP_KEY`. Off by
  default (#409, #410, #411)
- A mode whose source is off or has no key says so on its chip, and can't be turned on until the
  source is back (#411)
- Optional sound when you turn a mode on or off: rising for on, falling and quieter for off. Off by
  default, and silent with reduced motion (#377)
- The success measures report counts the globe's rendering work at Full and Lite quality, each
  against its own ceilings (#448)
- The ISS panel counts down to the next visible pass over the viewer's location, with its time, length,
  directions and height, from NASA's own trajectory. Without a location it asks for one (#408)
- The ISS track on the globe is the real path for the next 90 minutes. Without NASA's data it falls back
  to the earlier approximation of about 7 minutes (#408)
- Tropical cyclones and floods that GDACS rates Orange or Red, each with its own symbol on the globe, in
  the feed and in Settings. Red ones set off a critical alert. On by default, no key needed (#581, #582)
- The alert load in the success measures report includes Red cyclones and floods (#581)

### Fixed

- On touch screens the audio chime could stay silent, because the browser had not allowed sound yet
  when it was set up (#377)
- A source that fails on its first poll after a start is tried again within 5 minutes, not after its
  full interval, which is an hour for some (#409)
- The featured event moves on every 60 seconds, as intended, and the globe turns to each one. It
  goes round the top five events, and a new arrival gets its own full minute (#551)
- Callouts, lists and the event panel show when something happened in UTC, with the date after a
  day. Historical sites show their own date instead of the time they were loaded (#548)
- Portrait header panels no longer cover the first row of widgets (#546)
- In portrait, the featured event's callout stays readable when the event is off screen or under a
  panel (#547)
- Buttons, panels, lists and the ticker have the spacing they were designed with; a style rule had
  been cancelling it. Panels at the top no longer cover the widgets below them (#554)
- The battles of Thermopylae and Marathon are dated BC (#553)
- The web version works from another device on the network. Before, the page was blank unless it
  was opened on the machine that runs the server
- The volcano layer reads the current USGS response, places volcanoes on the globe, and shows the
  source as degraded when a response is not recognised (#541)
- An alert that is still in force no longer chimes or takes the featured slot again on every
  update; only new or worsening events do (#541)
- Event history survives a clock that runs ahead, repeated corruption, a damaged index and a file
  deleted while the app runs (#542)

### Changed

- The Geologic Pulse panel is now Earth Pulse, because cyclones and floods are in it (#582)
- A live event stays until a more relevant one needs its place on the same continent, instead of
  leaving when 100 newer events have arrived. Markers and the featured event favour recent events
  over strong old ones (#559)
- Event Rate, By Type and Severity count everything the sources reported, not only the events on
  display. Event Rate no longer counts planets, historical sites and readings (#564)
- The aurora zone's edge follows the Kp index, using NOAA's rule, and is centred on the magnetic pole
  instead of the geographic one (#414)
- The volcano source is credited to USGS, which it always came from, instead of Volcano Discovery
- The PRD, specification, README and other documents describe the current product, with an index in
  `docs/README.md` (#555)
- Major upgrades: Electron 45 (#569) and helmet 9 (#573)

## [0.3.0] - 2026-12-26

First packaged release. Linux only (`.AppImage` and `.deb`).

**Known limits:**

- Weather and headlines need API keys, and the installed app has no screen for entering them. Set
  `OPENWEATHER_API_KEY` and `NEWSAPI_KEY` in the environment that starts the app.
- The volcano layer may be empty because the USGS feed changed (#541).

### Added

- Automatic quality adjustment: slow displays drop effects step by step, down to a 30 fps cap
  and a simpler earth surface, and recover one level at a time (#435)
- Event history: the server keeps 90 days of earthquake, aurora and volcano observations in
  SQLite, ready for baselines (#534). Volcano history starts once #541 is fixed
- Callouts mode (key 6): a leader line and readout for the featured event (#389, #390)
- Pulse rings scale in number and reach with severity, capped for performance (#391, #392)
- Mode Deck: toggle Terminator, Cities, Grid, ISS Track and Aurora from the screen,
  number keys or a TV remote; choices persist (#525)
- Live solar terminator and a sun-driven day/night globe (#525)
- Solar position utility (#481)
- Performance tiers, frame budget and effect checklist in `docs/specs/SPEC-384.md`
- Claude Code agents, skills and rules (#439)
- Settings panel: event mutes, ticker speed, location override; portrait layout and
  severity chime (#247, #248)
- Headline ticker, ISS arc, aurora zones and night lights
- Visualization plugin registry, historical context and Past Echoes panel

### Fixed

- Aurora readings had the wrong time on machines not set to UTC (#534)
- Release workflow: one publisher, update file names that match the uploaded files, a tag and
  version check, and a build-only rehearsal run (#532)
- The AppImage keeps its file name across updates, so autostart entries keep working (#543)
- `docs/RELEASE.md` recovery steps, which would have reinstalled the broken release (#532)
- The featured event is now one with a location when any has one, so the globe can show it,
  also when planets or asteroids arrive in their own update (#539)
- Routine weather and the ISS no longer crowd stronger events out of the featured slot (#539)
- The featured ISS callout follows the station, and muted event types are never featured (#539)
- Hidden city labels no longer cost a draw call each (#436)
- Built Electron main and preload failed under ESM (#480)
- Express 5 SPA fallback crashed production startup (#428)

### Changed

- Major upgrades: vitest 5, vite 8 with electron-vite 6, Electron 44, three, dotenv 18,
  jest-dom 7

### Security

- Cleared high and critical `npm audit` findings, including a `tar` override to 8 (#524)

- **Production dependency vulnerabilities fixed** (#416)

  Updated `proxy-addr` to 2.0.8 (critical, IP spoofing via IPv4-mapped IPv6 trust
  subnet), `axios` to 1.20.0 (high, six advisories) and `socket.io-parser` to 4.2.7
  (high, zero-attachment memory exhaustion). `npm audit --omit=dev` reported no
  vulnerabilities at the time. Also applied in-range updates (react 19.3, express 5.3, helmet 8.3,
  socket.io 4.8.4, electron 42.11, vitest 4.1.12 and other dev tooling). Major-version
  bumps are tracked separately in #417.

### Added

- **Oblivion design system reference documents** (`PRODUCT.md`, `DESIGN.md`) (PR #225)

  Added two root-level reference files that give AI agents and contributors a shared
  vocabulary for the World Pulse product and the Oblivion visual design system.

  `PRODUCT.md` -- product register, user profile, brand personality (cinematic /
  precise / ambient), anti-references (glassmorphism, gradient abuse, consumer-app
  chrome), design principles, color token table, and typography rules.

  `DESIGN.md` -- full Oblivion CSS custom property token tables (backgrounds, text,
  accent, semantic, glow), canonical severity color mapping shared between UI badges
  and Three.js globe markers, motion timing/easing tokens with `prefers-reduced-motion`
  commitment, component specs (`ob-panel` corner ticks, `ob-scanline`, Globe r3f layer
  stack, HUD z-index table, severity badge), and anti-pattern list.

  Also added `.gitignore` block for ephemeral Impeccable working files (screenshots,
  session state, per-dev local config, live-mode previews).

- **Backend hardening** (PR #225)

  Added `helmet` HTTP security headers middleware to all API responses.
  Added in-process rate limiter on `/api/weather` (10 req/IP/min) to protect the
  upstream API key on 24/7 deployments.
  `sweepStaleEvents()` now also evicts expired weather-cache and rate-limiter bucket
  entries to prevent unbounded memory growth.
  Graceful shutdown now handles both `SIGTERM` and `SIGINT` (ctrl-c in dev mode).

## [0.2.0] - 2026-06-28

### Added

- **Mission-control side-column telemetry widgets** (`feat(dashboard): side columns`)

  Filled the two empty vertical edges of the globe-dominant dashboard with
  compact, animated HUD widgets in a "For All Mankind" × Oblivion style,
  sourced entirely from the existing Zustand `events` store -- no new
  dependencies, no new API calls.

  **Left column** (`SideColumns/LeftColumn.tsx`):
  - `SeismicWidget` -- last 6 earthquakes as magnitude segmented bars
  - `EventRateWidget` -- 24-hour event count sparkline
  - `TypeDistWidget` -- event counts by type, sorted descending
  - `SeverityWidget` -- critical/high/moderate/low severity histogram

  **Right column** (`SideColumns/RightColumn.tsx`):
  - `ISSWidget` -- altitude arc gauge + velocity readout
  - `AuroraWidget` -- Kp-index linear gauge with storm-level coloring
  - `AsteroidWidget` -- top 3 near-Earth approaches by miss distance
  - `WeatherWidget` -- relocated into the right column (previously built but unused)

  **Other changes:**
  - New `.ob-seg-bar`, `.ob-sparkline`, `.ob-stat-readout` CSS primitives
    in `src/renderer/index.css`, respecting `prefers-reduced-motion`
  - Extracted `getEventIndicator`'s type-to-symbol map out of `Ticker.tsx`
    into `src/renderer/utils/eventIndicators.ts`, shared with `TypeDistWidget`
  - Fixed `RightColumn`'s vertical offset (`top-[210px]` to `top-[460px]`)
    after manual verification showed it rendering behind `HudCollectorPanel`,
    whose height grows with the number of registered collectors

  **Build stats:**
  - Test suite: **481 tests passing** across 50 files
  - Lint: clean (zero warnings)
  - Typecheck: clean

  **Before:** both vertical screen edges were empty; only top-corner HUD
  panels, the slide-in event panel, and the bottom ticker were populated.

  **After:** both edges show live, independently-scrollable telemetry
  widgets that hide individually when their underlying event type has no data.

- **Natural Earth 110m coastline pipeline** (`feat(globe): #115`)

  Replaced the 30-segment hand-drawn coastline approximations on the 3D globe
  with real-world Natural Earth 110m data (134 features, 5,128 coordinate pairs).

  **What the globe now renders:**
  - Accurate continental outlines sourced from Natural Earth 110m dataset
  - Island and peninsula detail faithful to the 110m resolution
  - All coastlines rendered as continuous polylines via the `CoastlineSource`
    abstraction -- swapping to a higher-resolution dataset (50m, 10m) requires
    only a one-line import change in `geoJsonCoastlineSource.ts`

  **Pipeline components added:**
  - `src/renderer/components/Globe/ne_110m_coastline.geojson` -- source data
    (136 KB raw, 48 KB gzip)
  - `src/renderer/components/Globe/geoJsonParser.ts` -- pure parser with full
    runtime shape-guards (per-feature, per-geometry, per-coordinate validation)
  - `src/renderer/components/Globe/geoJsonCoastlineSource.ts` -- pre-parsed
    singleton with dev-mode empty-dataset warning
  - `scripts/vite-plugins/geojson.ts` -- shared Vite/Vitest/Electron-vite
    plugin for `.geojson` module imports
  - `src/renderer/geojson.d.ts` -- TypeScript module type declaration

  **Build stats (CI verified):**
  - Total gzip bundle: **347 KB** (within 500 KB target)
  - Test suite: **156 tests passing** (5 new malformed-input guard tests added)
  - Lint: clean (zero warnings)
  - Renderer build: success

  **Before (hand-drawn approximation):**
  Coastlines were 30 straight-line segments per continent, visually approximate
  and not geographically accurate.

  **After (Natural Earth 110m):**
  Coastlines follow real-world geometry -- continents, major islands, and
  peninsulas are all correctly outlined at 1:110,000,000 scale resolution.

---

## [0.1.0] - 2026-01-01

### Added

- Initial release: Phase 0 foundation complete
- React 18 + Three.js 3D globe renderer
- Zustand state management
- Express + Socket.io backend with plugin-based data collectors
- Electron wrapper for desktop deployment
- Oblivion dark aesthetic design system
- Earthquake, ISS, aurora, volcano, asteroid, and planet visibility collectors
