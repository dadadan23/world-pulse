# World Pulse: Technical Specification

**Describes:** `main` as of 2026-12-27 (v0.3.0 plus PRs #545, #550 and #552)
**Status:** As built. The original plan (2026-01-31) is in the git history of this file

What the product should do, and what is still open, is in the [PRD](./docs/prd/PRD-world-pulse.md). This document says how it works.

---

## 1. System overview

```mermaid
flowchart LR
  F[Public feeds] --> C[Collectors]
  C -->|validated events| M[Event cache<br/>100 newest, in memory]
  C -->|slim observations| H[(SQLite history<br/>90 days)]
  H --> B[Baseline job<br/>every 5 min]
  M -->|Socket.io| R[React + Three.js display]
  B -->|Socket.io| R
  R -->|REST: status, weather, location| M
```

One Node.js server polls the feeds and pushes events to any number of displays. The display holds its own settings. The server works without the history file, without API keys, and with any feed down.

### Deployment modes

| Mode | How it runs | State |
|---|---|---|
| Desktop (primary) | Electron starts the server as a child process and restarts it up to 3 times after a crash | Released for Linux |
| Web, single process | Express serves the API, Socket.io and the built display on one port. Also the Docker image | Works; use a trusted network, because there is no sign-in |
| Development | Vite on 5173, server on 3000 | Works |

## 2. Technology

| Layer | Choice |
|---|---|
| Runtime | Node.js 24 LTS |
| Language | TypeScript 6, strict, ES modules |
| Display | React 19, Three.js with react-three-fiber 9 and drei 10, Zustand 5, Tailwind CSS 4 plus the Oblivion CSS |
| Server | Express 5, Socket.io 4, axios, helmet |
| Storage | SQLite through Node's built-in `node:sqlite` ([ADR-534](./docs/adr/ADR-534.md)) |
| Desktop | Electron 44, electron-builder, electron-updater |
| Build | Vite 8, electron-vite 6, esbuild |
| Tests | Vitest 5, Testing Library, Supertest, Playwright |

`package.json` has the exact versions. Decisions and their reasons are in [`ARCHITECTURE.md`](./ARCHITECTURE.md).

## 3. Data sources

| Source | Provider | Poll | Key | Tier |
|---|---|---|---|---|
| Earthquakes, magnitude 2.5 and up, last 24 hours | USGS | 5 min | No | Primary |
| Volcanoes above their normal alert level (US only) | USGS | 15 min | No | Primary |
| Local weather | OpenWeather | 15 min | `OPENWEATHER_API_KEY` | Primary |
| Headlines | NewsAPI | 15 min | `NEWSAPI_KEY` | Primary |
| Aurora (Kp index) | NOAA SWPC | 5 min | No | Supplementary |
| Solar wind and X-rays (readings, not events) | NOAA SWPC | 5 min | No | Supplementary |
| Wildfires (groups, not events) | NASA FIRMS | 1 h | `FIRMS_MAP_KEY` | Supplementary |
| Tropical cyclones at Orange or Red | GDACS | 30 min | No | Supplementary |
| Floods at Orange or Red | GDACS, up to a week behind | 30 min | No | Supplementary |
| ISS position | wheretheiss.at, Open Notify | 10 s | No | Supplementary |
| ISS trajectory (a path, not events) | NASA flight controllers | 6 h, only if changed | No | Supplementary |
| Near-Earth asteroids | NASA NeoWs | 30 min | `NASA_API_KEY`, optional | Supplementary |
| Planets and Moon | Computed on the server | 1 h | No | Supplementary |
| Historical events (shipwrecks, battles) | Bundled data | 24 h | No | Supplementary |

Local weather and headlines find the server's location from its IP address through ipapi.co, unless the operator sets a location. All sources use HTTPS except Open Notify, which offers only HTTP.

### Collector rules

Every source extends `BaseCollector` and is registered with a manifest in `src/server/index.ts`.

- Failed polls back off exponentially, up to 5 minutes. After 5 failures in a row the source is disabled, then tried again after 30 minutes.
- A source with a missing required key is skipped and shown as KEY MISSING.
- A source with no successful update within its expected time is shown as stale.
- If any primary source is unhealthy, the display shows a banner.
- Events that do not match the `Event` contract are dropped.

To add a source, follow the [authoring guide](./docs/extensions/AUTHORING_GUIDE.md).

## 4. Event contract

Defined in `src/shared/types.ts`, which is the only place types are shared across layers.

```typescript
interface Event {
  id: string;
  timestamp: number; // Unix ms
  type: EventType;
  source: string;
  location: { lat: number; lon: number; name?: string } | null;
  severity?: number; // 0 to 10
  title: string;
  description?: string;
  data: Record<string, unknown>;
}
```

**Severity** drives colour, order, rings and alerts: 7 and up is critical, 4 and up is elevated, below 4 is nominal.

**Cache:** the server keeps the most relevant events of each continent (section 7). A new event with the same id replaces the old one.

## 5. API

### REST

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Process health, memory, collectors, and `history`: `ok` or `unavailable` |
| GET | `/api/status` | `ready` or `degraded`, and the health of each source |
| GET | `/api/events` | Cached events |
| GET | `/api/weather?lat=&lon=&name=` | Weather for a point. Cached for 10 minutes; 10 requests per minute per IP address |
| POST | `/api/settings/location` | Set the location for local weather and headlines: `{ lat, lon, name?, countryCode? }` |
| DELETE | `/api/settings/location` | Go back to the detected location |

The location is kept in server memory. The display sends it again when it reconnects.

### Socket.io, server to client

| Event | Payload | When |
|---|---|---|
| `events:initial` | `{ events, timestamp }` | On connect |
| `events:new` | `{ events, expired, timestamp }` | After a poll that brings something to show. `expired` lists the ids that made way |
| `baselines:update` | `BaselinesPayload` | On connect once computed, then every 5 minutes |
| `space-weather:update` | `SpaceWeather` | On connect once read, then every 5 minutes |
| `fires:update` | `FiresPayload` | On connect once read, then every hour |
| `iss-trajectory:update` | `IssTrajectory`: the coming 48 hours | On connect once read, then every 6 hours |
| `activity:update` | `ActivityPayload` | On connect once known, then after each fetch of earthquakes, headlines, volcanoes, cyclones, floods or asteroids |
| `collector:disabled` | `{ name, reason, timestamp }` | When a source is disabled |

There is no authentication. The location endpoint can be changed by anyone who can reach the server, so do not expose it to the internet.

## 6. History and baselines

- **Stored:** earthquakes, Kp readings and elevated volcanoes, plus which hours were covered, for 90 days. No news text, weather or viewer location.
- **Baseline:** the last 24 hours against the median of the complete UTC days in the window (30 days by default). Rules: [ADR-400](./docs/adr/ADR-400.md).
- **Failure:** history never affects live events. A corrupt file is set aside and a new one is started.

## 7. Display

The globe fills the viewport and everything else is a fixed overlay. Layers, colours, motion and portrait layout are in [`DESIGN.md`](./DESIGN.md).

### State

| Store | Holds | Persisted |
|---|---|---|
| `useAppStore` | Connection, events, featured and selected event, open dialogs | No |
| `useSettingsStore` | Mutes, speeds, alerts, modes, Showtime, quality, location | In the browser, as `world-pulse-settings` |
| `useAlertStore` | The current alert and its queue | No |

Persisted values are checked on load, and an unusable one falls back to its default.

### Running version

The Vite plugin `scripts/vite-plugins/buildInfo.ts` writes version, branch, commit and edit state into a `<meta>` tag of `index.html`, and the foot of Settings shows it. It is a release only if the commit carries the tag `v<version>` and app files are unedited. It describes the display, not the server, which can be a different build when the two are started separately.

### Modes, scenes and Showtime

Modes are declared in `src/renderer/modes/registry.ts`, each with its hotkey, default and rendering cost. Scenes are lists of modes in `scenes.ts`. What is on screen is decided in this order: a held preview, then Showtime, then the viewer's choice. Previews and Showtime are never saved.

### Space weather and the aurora zone

Space Wx mode replaces the aurora widget with a panel of Kp, solar wind, Bz and X-ray class. A reading older than 30 minutes is marked as stale. The aurora zone's edge is at 66° magnetic latitude, less 2° for each Kp step, around the geomagnetic pole. Feeds, rule and limits: [ADR-412](./docs/adr/ADR-412.md).

### ISS track and passes

The server sends NASA's trajectory and the display does the rest (`src/renderer/iss/`), so the viewer's location is not needed on the server. The globe shows the ISS's path for the next 90 minutes, the first 7.5 of them brighter. The ISS panel shows the next visible pass: the ISS at least 10° up and in sunlight, the sun at least 6° down. It uses the location in settings, then the device's, and asks for one if there is neither.

Without a trajectory, or once it has run out, the track is an approximation of about 7 minutes and the pass is hidden. Accuracy and limits: [ADR-407](./docs/adr/ADR-407.md).

### Wildfires

Fires mode draws satellite heat detections of the last 24 hours as amber squares, one per area of about 220 km, at most 1,000 (250 from ladder level L3). Selecting one opens its details. They have no severity, so they are never featured and never alert. Rules and limits: [ADR-409](./docs/adr/ADR-409.md).

A mode whose source is off or has no key can't be turned on; its chip shows NO DATA or NO KEY.

### Cyclones and floods

Current events that GDACS rates Orange (severity 6) or Red (severity 8) are ordinary events with their own symbol on the globe, always on unless muted. Their time is GDACS's last update. When an alert ends, the event says so, drops to severity 2 and stays until something more relevant needs its place. Often there are none. Rules and limits: [ADR-415](./docs/adr/ADR-415.md).

### Featured event

Notable events (severity 5 and up, last 30 minutes) come first, by severity, then the rest by relevance: severity less a point for every four hours of age. Events with a location are preferred, and historical sites come last. The slot moves on every 60 seconds among the top five.

### Start view

The globe starts at the viewer's longitude and holds still for 15 seconds, then turns to the featured event. The longitude comes from the place in settings, then the device's location, then the time zone. Taking hold of the globe ends the start view.

### Which events are kept

Live events have 12 places on each continent. When it is full, a new event replaces the least relevant one there; age alone removes nothing. Six historical sites are on the globe at a time, and one changes every two minutes. Rules: [ADR-559](./docs/adr/ADR-559.md).

### Critical alerts

`src/renderer/alert/alertMachine.ts` is a pure state machine: ambient, alert, cooldown (60 seconds). At most 3 alerts wait. An event older than an hour does not alert (6 hours for aurora, cyclones and floods), and one that already alerted does so again only if its severity rises by at least 1. Events already present when the display connects do not alert.

### Rendering quality

A check at startup picks a display tier, and a governor watches frame times and moves between seven levels, L0 (full) to L6. Rules and budgets are in [SPEC-384](./docs/specs/SPEC-384.md). With reduced motion the globe is drawn only when something changes.

### Extension points

Collectors are fully pluggable. A `VisualizationRegistry` exists for globe layers, but the globe does not use it yet: today a new layer is added in `Globe.tsx` and, if it can be toggled, in the mode registry.

## 8. Configuration

| Variable | Default | Purpose |
|---|---|---|
| `OPENWEATHER_API_KEY` | none | Weather. Without it the source is off |
| `NEWSAPI_KEY` | none | Headlines. Without it the source is off |
| `NASA_API_KEY` | `DEMO_KEY` | Asteroids. The demo key has a low daily limit |
| `FIRMS_MAP_KEY` | none | Wildfires. Without it the source is off |
| `PORT` | 3000 | Server port |
| `DB_PATH` | `./data/world-pulse.db` | History file. The installed app and Docker set their own |
| `BASELINE_WINDOW_DAYS` | 30 | From 21 to 89 |
| `NODE_ENV` | none | `production` makes the server serve the built display |
| `VITE_SERVER_URL` | the page's own address | Only needed when the page and server have different origins. Fixed when the display is **built**. Development and the desktop app default to `http://localhost:3000` |

Development reads `.env.local`, then `.env`.

## 9. Quality, security and release

- **Every pull request:** lint, formatting, type check, unit tests with coverage (80% threshold), Playwright tests, build, CodeQL, `npm audit` (high and critical block for production dependencies) and a linked issue.
- **Tests** sit next to the code as `*.test.ts(x)`; end-to-end tests are in `e2e/`.
- **Security:** helmet headers, input checks on every endpoint, no Node access from the Electron window, secrets only in the environment. See [`SECURITY.md`](./SECURITY.md).
- **Release:** a version tag builds and publishes the Linux packages. See [`docs/RELEASE.md`](./docs/RELEASE.md).

## 10. Known limits

| Limit | Effect | Tracking |
|---|---|---|
| ISS passes are known 48 hours ahead | Between periods of visible passes, the panel says that none is visible | None |
| ISS trajectory has no fixed schedule | If NASA stops publishing, passes stop within 15 days ([ADR-407](./docs/adr/ADR-407.md)) | None |
| No key entry in the installed app | Keys must be set in the environment | No issue yet |
| Frame budgets are assumptions | No real device has been measured | #434, #549 |

## 11. Source layout

```
src/
├── main/        Electron: window, server process, updates
├── renderer/    Display
│   ├── alert/       Critical event alerts
│   ├── components/  Globe, panels, Mode Deck, dialogs
│   ├── historical/  Past Echoes scoring and sensitivity rules
│   ├── modes/       Mode registry, scenes, Showtime
│   ├── quality/     Display tier, governor
│   └── store/       Zustand stores
├── server/      Express, Socket.io
│   ├── baselines/   Rolling medians
│   ├── collectors/  One file per source
│   └── history/     SQLite store
└── shared/      Types used by every layer
e2e/             Playwright tests
scripts/         Build, release and performance tools
```
