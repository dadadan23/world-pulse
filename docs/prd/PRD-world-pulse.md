# PRD: World Pulse

**Version:** 3.0 (as shipped, plus the open phase)
**Date:** 2026-12-27
**Status:** Active
**Replaces:** 2.0 "Vision Realignment" (2026-04-25), which is in the git history of this file

Requirement status comes from reading the code on `main` after PR #552. "Shipped" means the behaviour is in the code. It does not mean it was tested on a real display; see [section 8](#8-what-has-not-been-verified).

---

## 1. Vision

World Pulse is a cinematic, always-on display of what is happening on Earth right now. A 3D globe fills the screen. Earthquakes, volcanoes, aurora, the ISS and other events appear on it as they happen, with translucent panels around it. Someone who glances at it from across the room should know within seconds what matters, whether it is unusual, and whether the data can be trusted.

The visual benchmark is the interface design of the film *Oblivion*, with NASA's Earth visualizations. The design rules are in [`DESIGN.md`](../../DESIGN.md), and the product voice is in [`PRODUCT.md`](../../PRODUCT.md).

## 2. Users and constituents

| Who | What they need | How the product answers |
|---|---|---|
| **The Observer** (primary): leaves it running on a TV, monitor or tablet and glances at it | Readable from 2 to 3 metres, calm, no interaction required | Featured event, callouts, Showtime, critical alerts that end by themselves |
| **The operator**: installs it and keeps it running | Few keys to manage, unattended updates, survives failures | Works without API keys, silent updates, degraded states, quality governor |
| **People sensitive to motion or colour** | No forced motion, no colour-only meaning | Reduced-motion mode; severity always has a number or word |
| **Contributors** | Add a source or mode without touching the core | Collector manifests, mode registry, [authoring guide](../extensions/AUTHORING_GUIDE.md) |
| **Data providers** | Fair use | Fixed polling intervals, backoff, attribution in the source list |

**Context of use:** 1080p to 4K, landscape or portrait, always on, usually with no keyboard or mouse. Phones are out of scope.

## 3. Goals and non-goals

### Goals

1. The globe is the interface. Everything else is laid over it.
2. One event at a time has the viewer's attention.
3. The display says whether today is normal.
4. Every source shows whether it is live, stale or missing.
5. It runs unattended for weeks and slows down gracefully on weak hardware.

### Non-goals

- User accounts, sign-in or multi-user state
- Mobile phones
- An analytics tool. Baselines answer "is this normal?" and stop there
- A news reader. Headlines scroll in the ticker; articles are not shown
- Emergency alerting. Alerts are for awareness and depend on third-party feeds that can be late or down

### Changed since version 2.0

| Version 2.0 said | Now | Why |
|---|---|---|
| No settings UI | There is a settings panel | Epic #226: a shared display needs mutes, location and speed |
| No persistence beyond 100 events | 90 days of slim history on the server | #534: baselines need it |
| No charts or time series | Small baseline gauges with a 30-day trace | Epic #349: a count means nothing without "normal" |
| No interaction | Still not required, but there are modes, scenes and hotkeys | Epic #347 |

## 4. Requirements

Status: **Shipped**, **Partial**, **Open** (not built) or **Unverified** (built, but the target was never measured).

### R1: Globe-first layout

| ID | Requirement | Status |
|---|---|---|
| R1.1 | The globe canvas fills the viewport and the page never scrolls | Shipped |
| R1.2 | Panels are fixed overlays above the canvas | Shipped |
| R1.3 | Panels cover at most 30% of the screen by default | Unverified |
| R1.4 | Portrait displays get a stacked layout with no widget removed (#227) | Shipped |

### R2: Location

| ID | Requirement | Status |
|---|---|---|
| R2.1 | Ask for location once, with a 10 second limit, and carry on silently if refused | Shipped |
| R2.2 | Start the globe at the viewer's location or general region | Shipped. For 15 seconds, then it turns to the featured event. Uses the place from settings, then the device's location, then the time zone (#559) |
| R2.3 | Pulse a beacon at the viewer's location | Shipped |
| R2.4 | Let the operator set the location for local weather and headlines | Shipped |

### R3: Globe fidelity

| ID | Requirement | Status |
|---|---|---|
| R3.1 | Realistic coastlines and country borders, drawn in the Oblivion style. Replaces the satellite-image surface (owner, 2026-12-27) | Shipped from Natural Earth 1:110m data, its least detailed scale |
| R3.2 | Visible atmosphere glow and a star field of at least 800 stars | Shipped |
| R3.3 | Day and night follow the real position of the sun (#357) | Shipped |
| R3.4 | City lights on the night side | Shipped as city points. They stay as they are, with no night texture (owner, 2026-12-27) |

### R4: Events on the globe

| ID | Requirement | Status |
|---|---|---|
| R4.1 | Up to 50 markers, coloured by severity, appearing over 300 ms | Shipped |
| R4.2 | Pulse rings: one from severity 5, two from 7, three from 9; at most 8 moving at once | Shipped |
| R4.3 | A featured event that the globe turns to, changing every 60 seconds among the top five | Shipped |
| R4.4 | A callout that connects the featured event to its readout | Shipped, off by default |
| R4.5 | Aurora shown as polar zones that brighten with severity and reach as far as the Kp index suggests | Shipped (#414) |
| R4.6 | ISS ground track for the next 90 minutes | Shipped, from NASA's trajectory (#408). Without it, an approximation of about 7 minutes |
| R4.7 | A live event stays until a newer, more relevant live event on the same continent replaces it | Shipped, with 12 places on each continent (#559, [ADR-559](../adr/ADR-559.md)) |
| R4.8 | Historical events rotate: ones already shown or opened make way for others and can return in a later rotation. Those related to a live event come first where possible | Shipped. Six at a time, one changes every 2 minutes (#559) |

### R5: Panels

| ID | Requirement | Status |
|---|---|---|
| R5.1 | Status panel: connection, UTC time, event count, location | Shipped |
| R5.2 | Source list with state and age of the last update; full directory on request | Shipped |
| R5.3 | Ticker of up to 10 items: headlines when available, otherwise the most severe events | Shipped |
| R5.4 | Event details open on click and close after 8 seconds | Shipped |
| R5.5 | Sky Map in a dialog, not in the main layout | Shipped |
| R5.6 | Past Echoes: historical events near the selected one | Shipped |

### R6: Modes, scenes and Showtime (epic #347)

| ID | Requirement | Status |
|---|---|---|
| R6.1 | Nine modes, toggled by touch, mouse, number key or TV remote; choices persist | Shipped |
| R6.2 | Hold a mode to preview it; release to revert | Shipped |
| R6.3 | Four scenes that each switch a set of modes | Shipped with placeholder contents. See OQ-3 |
| R6.4 | Showtime cycles the scenes when nobody is there and restores the viewer's modes on any input | Shipped, on by default after 30 seconds |
| R6.5 | The deck shrinks when idle | Shipped, after 6 seconds |
| R6.6 | Optional sound when a mode changes (#377) | Shipped, off by default. Reduced motion keeps it silent |

### R7: Critical event alerts (#361)

| ID | Requirement | Status |
|---|---|---|
| R7.1 | An event at or above a threshold dims the panels and turns the globe to it | Shipped, on by default from severity 7 |
| R7.2 | Every alert is bounded, shows its countdown and can be dismissed | Shipped, 45 seconds by default |
| R7.3 | The same event does not alert twice unless it gets clearly worse; old news does not alert | Shipped |
| R7.4 | Operators can change the threshold and hold time, turn alerts off, and run a drill marked as not real | Shipped |
| R7.5 | Optional audio chime | Shipped, off by default |

### R8: Context and trust (epic #349)

| ID | Requirement | Status |
|---|---|---|
| R8.1 | Compare the last 24 hours with the median day for earthquakes, Kp index and volcano alerts | Shipped, off by default |
| R8.2 | Never show "normal" before there is enough history; show progress instead | Shipped: 7 days, or 14 for volcanoes |
| R8.3 | Show an outage as unknown, never as a quiet day | Shipped |
| R8.4 | Predict ISS passes over the viewer (#366) | Shipped in the ISS panel, up to 48 hours ahead (#408, [ADR-407](../adr/ADR-407.md)). Needs a location |

### R9: New data (epic #350)

| ID | Requirement | Status |
|---|---|---|
| R9.1 | Space weather: Kp, solar wind, flares (#368) | Shipped as Space Wx mode, off by default ([ADR-412](../adr/ADR-412.md)). No scene includes it yet |
| R9.2 | Wildfires from NASA FIRMS (#367) | Shipped as Fires mode, off by default; needs a free key ([ADR-409](../adr/ADR-409.md)). Not yet run against live data. No scene includes it yet |
| R9.3 | Disaster alerts from GDACS or EONET (#369) | Shipped: tropical cyclones and floods that GDACS rates Orange or Red (#581, #582, [ADR-415](../adr/ADR-415.md)), on by default. Not yet seen with a live event |

### R10: Performance

| ID | Requirement | Status |
|---|---|---|
| R10.1 | 60 fps on recommended hardware, 30 fps on the minimum | Unverified on real hardware. Budgets: [SPEC-384](../specs/SPEC-384.md) |
| R10.2 | Reduce effects automatically when frames are missed, and recover | Shipped |
| R10.3 | Never remove severity cues to save frames | Shipped |
| R10.4 | Memory stays bounded over weeks | **Partial.** Every group of events has a fixed number of places (ADR-559). No long run has been measured |

### R11: Accessibility

| ID | Requirement | Status |
|---|---|---|
| R11.1 | With reduced motion, nothing pulses, spins or sweeps, and the globe is drawn only when something changes | Shipped |
| R11.2 | Severity always has a number, word or shape as well as a colour | Shipped |
| R11.3 | Controls work from a keyboard | Shipped for the deck and dialogs. No full WCAG 2.1 AA audit has been done |

### R12: Installation and updates

| ID | Requirement | Status |
|---|---|---|
| R12.1 | Linux AppImage and `.deb` that update without asking | Shipped in v0.3.0. No real update between two published versions has happened yet |
| R12.2 | macOS and Windows packages | Open. macOS is blocked by Apple Developer signing (#533) |
| R12.3 | Enter API keys inside the installed app | Open; no issue yet. Keys come from environment variables |
| R12.4 | One web server showing the display on other devices | Shipped with PR #557 |
| R12.5 | Show which version is running, and for unreleased builds the exact branch and commit (owner, 2026-12-28) | Shipped at the foot of Settings (#578). It describes the display, not the server |

## 5. Success measures

| Measure | Target | State |
|---|---|---|
| 60-second test | Someone new says it looks like NASA or a film | Not run |
| Glance test | From 3 metres, a viewer can name the most important event within 5 seconds | Not run |
| Frame rate | R10.1 on real devices | Blocked: Raspberry Pi (#540), other GPUs (#549) |
| Unattended run | 7 days without a restart or growing memory | Not run |
| Alert load | At most 7 a week at the default settings (owner, 2026-12-27), so that nobody turns them off | 5.5 a week, from replaying 91 days of real earthquakes. The report now adds Red cyclones and floods, expected to be about 0.2 a week. Geomagnetic storms and volcanoes are not counted. Not measured with live feeds |
| Quality gate | `npm run validate` and end-to-end tests pass | Checked on every pull request |

The owner agreed to the glance, unattended-run and alert-load measures on 2026-12-27.

Every pull request and release gets a [report on these measures](../measures/README.md). It says which ones were not measured.

## 6. Roadmap

| Order | Work | Depends on |
|---|---|---|
| Blocked | Sweep (#360), phosphor and burn-in drift (#362) | Test on real hardware (#437), then Pi setup (#540) |
| Blocked | macOS app | Apple Developer signing (#533) |

Features proposed in 2026 but not planned: news sentiment map, calendar, music and ocean data. They were in the original specification and have no open issues.

## 7. Open questions for the owner

| # | Question | Recommendation |
|---|---|---|
| OQ-3 | What should each scene contain (R6.3)? The owner will come back to this | Try the current four on the real display, then decide |

Decided by the owner on 2026-12-27:

| # | Question | Decision |
|---|---|---|
| OQ-1 | Where should the globe start? | At the viewer's location or general region, because it frames events in a familiar place (R2.2) |
| OQ-2 | Is a satellite-image earth still wanted? | No. The intent was a globe, maps and borders that are realistic within the Oblivion style (R3.1) |
| OQ-4 | Which night-lights texture? | None. Keep the city points as they are (R3.4) |
| OQ-5 | Which events should expire, and when? | A live event goes only when something newer and more relevant on its continent replaces it (R4.7). Historical events rotate, and those related to live events come first where possible (R4.8) |

Closed: version 2.0 asked where the ISS track is computed. The browser computes it from NASA's trajectory, which the server fetches ([ADR-407](../adr/ADR-407.md)).

## 8. What has not been verified

Automated tests and screenshots cover the behaviour above, using a software renderer and mostly sample data. These have not been tested: a real GPU, a touch screen, a TV remote, a long unattended run, and the installed app with every live feed.

## 9. References

- [Technical specification](../../SPEC.md)
- [Next-phase proposal](../proposals/NEXT-PHASE-EPICS.md), with the reasoning behind epics #347 to #350
- [Display targets and frame budget](../specs/SPEC-384.md)
- [Baselines](../adr/ADR-400.md), [event history](../adr/ADR-534.md) and [event replacement](../adr/ADR-559.md)
