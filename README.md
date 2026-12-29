# World Pulse 🌍

> A real-time information radiator visualizing global events on an interactive 3D globe.

**Latest release:** [0.3.0](https://github.com/dadadan23/world-pulse/releases/latest) (Linux)  
**On `main`, not released yet:** baselines, critical alerts, scenes and Showtime. See the [draft notes](./docs/release-notes/next.md)

---

## What Is This?

World Pulse is a 24/7 ambient display for a TV, tablet or spare monitor. It streams live events and shows them on a dark 3D globe in the style of the film *Oblivion*.

- 🌍 **Live events:** earthquakes, US volcanoes, aurora, the ISS, near-Earth asteroids, planets, local weather and headlines
- 🌀 **Tropical cyclones and floods:** the serious ones worldwide, from [GDACS](https://www.gdacs.org/). For information, not for safety decisions
- 🎯 **One thing at a time:** the globe turns to a featured event every 60 seconds
- 🚨 **Critical alerts:** a severe event takes over the display for a short, bounded time
- 📊 **Now versus normal:** today against the median day of the past 30
- ☀️ **Space weather:** Kp index, solar wind and solar flares, and an aurora zone that follows them
- 🛰️ **ISS passes:** a countdown to the next time you can see the space station from where you are, and its path for the next 90 minutes
- 🔥 **Wildfires:** heat seen by NASA satellites in the last 24 hours (free key)
- 🎬 **Modes, scenes and Showtime:** change the look with one key, or let it cycle by itself
- 🛰️ **Honest data:** every source shows whether it is live, stale or missing
- ♿ **Reduced motion** and severity that never relies on colour alone

![World Pulse with Callouts and Baselines on](./docs/screenshots/dashboard.png)

_Current `main`, shown with sample data._

---

## Install on Linux

Download from the [latest release](https://github.com/dadadan23/world-pulse/releases/latest) (64-bit
Intel/AMD only):

- **AppImage (recommended for unattended displays):** updates itself in place.
  ```bash
  chmod +x world-pulse-x86_64.AppImage
  ./world-pulse-x86_64.AppImage
  ```
- **`.deb`:** `sudo apt install ./world-pulse-<version>-amd64.deb`. Updates may ask for an administrator
  password.

Weather, headlines and wildfires need API keys. Set `OPENWEATHER_API_KEY`, `NEWSAPI_KEY` and
`FIRMS_MAP_KEY` in the environment that starts the app. macOS and Windows packages are not available yet.

---

## Quick Start

**Prerequisites:**
- Node.js 24 LTS
- npm
- macOS/Windows/Linux

**Setup:**
```bash
# Clone the repository
git clone https://github.com/dadadan23/world-pulse.git
cd world-pulse

# Install dependencies
npm install

# Copy environment template
cp .env.example .env.local

# Add your API keys to .env.local
# (See API Keys section below)

# Start development server
npm run dev

# Or launch in Electron
npm run dev:electron
```

---

## API Keys

The app runs without any keys. Each key turns on or improves one source:

| Key | Source | Without it |
|---|---|---|
| [OpenWeather](https://openweathermap.org/api) | Local weather | Source shows KEY MISSING |
| [NewsAPI](https://newsapi.org/) | Headlines | Source shows KEY MISSING; the ticker shows events instead |
| [NASA FIRMS](https://firms.modaps.eosdis.nasa.gov/api/map_key/) | Wildfires | Source shows KEY MISSING; the Fires mode stays off |
| [NASA](https://api.nasa.gov/) | Asteroids | Uses `DEMO_KEY`, which has a low daily limit |

Add them to `.env.local`:
```env
OPENWEATHER_API_KEY=your_key_here
NEWSAPI_KEY=your_key_here
NASA_API_KEY=your_key_here
FIRMS_MAP_KEY=your_key_here
```

---

## Using the Display

| Key | Action |
|---|---|
| `1` to `9` | Toggle Terminator, Cities, Grid, ISS Track, Aurora, Callouts, Baselines, Space Wx, Fires |
| Hold `1` to `9` | Preview the mode; it reverts on release |
| `Q` `W` `E` `R` | Scenes: Ambient, Analyst, Cinema, Storm |
| `Space` | Start or stop Showtime |
| `Esc` | Close a dialog |

Everything on the Mode Deck also works by touch, mouse, or arrow keys and Enter.

These are on by default and can be changed in Settings (the gear icon):

- **Showtime** starts after 30 seconds without input and stops on any input.
- **Critical alerts** start at severity 7 and last 45 seconds. **Run alert drill** shows what one looks like.
- **The Mode Deck** shrinks after 6 seconds without input.

Settings also has event mutes, ticker speed, display quality, an audio chime, a sound for mode changes and your location.

The foot of Settings says what is running. A release shows its version and commit. Any other build is
marked `DEV BUILD` and adds its branch, commit time and `LOCAL EDITS` if app files changed since the
commit. With `npm run dev` the page reloads and the label follows when you switch branch, commit or
pull. A Docker build shows the version only, because it has no git information.

---

## Event History

The server keeps 90 days of earthquake, aurora and volcano observations in a small SQLite file. The
Baselines mode uses it to show what is normal, once it has 7 days (14 for volcanoes).
The app works without it: if the file cannot be used, `/health` reports `"history": "unavailable"`.

| Build | Location |
|---|---|
| Desktop (installed) | `world-pulse.db` in the app's per-user data folder |
| Web / development | `./data/world-pulse.db` |
| Docker | `/app/data/world-pulse.db` |

Set `DB_PATH` to use another location. Keep it on a local disk rather than a network share, and run
only one server per file.

### Docker

Mount a volume or the history is lost when the container is replaced:

```bash
docker run -p 3000:3000 -v world-pulse-data:/app/data ghcr.io/dadadan23/world-pulse:latest
```

Then open `http://localhost:3000`, or port 3000 at the server's address from another device on your
network. The server has no sign-in, so keep it off the internet.

A bind-mounted host folder must be writable by the image's `node` user (uid 1000).

---

## Project Structure

```
world-pulse/
├── src/
│   ├── main/         # Electron: window, server process, updates
│   ├── renderer/     # React + Three.js display
│   ├── server/       # Express + Socket.io, collectors, history, baselines
│   └── shared/       # Types used by every layer
├── e2e/              # Playwright tests
├── docs/             # PRD, decisions, specs, release notes
└── scripts/          # Build, release and performance tools
```

---

## Development Commands

```bash
npm run dev              # Start dev server (frontend + backend)
npm run dev:server       # Start backend only
npm run dev:renderer     # Start frontend only
npm run dev:electron     # Launch Electron wrapper
npm test                 # Run all tests
npm run test:watch       # Run tests in watch mode
npm run test:coverage    # Run tests with coverage
npm run test:e2e         # Run Playwright E2E tests
npm run lint             # Check code style
npm run lint:fix         # Autofix lint issues
npm run format           # Format with Prettier
npm run typecheck        # TypeScript type checking
npm run validate         # Full pre-push check: typecheck + test + lint + build
npm run build            # Production build (renderer + server)
npm run build:electron   # Package desktop app (Linux is the only published target)
```

---

## Documentation

The [documentation index](./docs/README.md) lists everything. Most used:

- [PRD](./docs/prd/PRD-world-pulse.md): what it should do, and what is missing
- [Technical specification](./SPEC.md): how it works, API, configuration, known limits
- [Architecture decisions](./ARCHITECTURE.md) and [design](./DESIGN.md)
- [Contributing](./CONTRIBUTING.md) and [adding a data source](./docs/extensions/AUTHORING_GUIDE.md)
- [Changelog](./CHANGELOG.md) and [release process](./docs/RELEASE.md)

---

## Roadmap

**Next:** storm and flood alerts  
**Blocked:** macOS app (Apple signing, #533); Raspberry Pi tuning (hardware, #540)

Details and reasons are in the [PRD](./docs/prd/PRD-world-pulse.md#6-roadmap).

---

## Tech Stack

- **Frontend:** React + Three.js + Tailwind CSS
- **Backend:** Node.js + Express + Socket.io
- **Desktop:** Electron
- **Database:** SQLite (built into Node.js)
- **Testing:** Vitest + Playwright
- **Language:** TypeScript

---

## Security

This project follows security best practices:
- No secrets in code (use `.env.local`)
- Regular dependency updates via Dependabot
- CVE scanning in CI
- HTTPS-only external API calls

See [Security Policy](./SECURITY.md) for reporting vulnerabilities.

---

## License

[MIT](./LICENSE)

---

## Credits

Inspired by:
- The visual aesthetics of *Oblivion* and *The Matrix*
- GitHub's global activity visualizations
- Real-time security attack maps

Built by Dan Goldman with Amp 🎸
