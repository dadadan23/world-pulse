# World Pulse: Backlog

**Updated:** 2026-12-28, after PR #584

GitHub issues are the source of truth. This page explains the order. What each item is for is in the [PRD](./docs/prd/PRD-world-pulse.md).

## Shipped since v0.3.0

| PR | What |
|---|---|
| #545 | Baselines, working volcano feed, display quality setting |
| #550 | Critical event alerts, portrait layout and time fixes |
| #552 | Scenes, Showtime, hold to preview, featured rotation |
| #557 | Bug fixes: BC dates (#553), spacing (#554), web version blank on other devices |
| #560 | Globe starts near the viewer, live events replaced by relevance on each continent, historical sites rotate (#559) |
| #562 | Space weather panel, aurora zone that follows Kp (#412 to #414) |
| #565 | Success measures report on pull requests and releases (#563) |
| #566 | Event Rate, By Type and Severity count every recent event (#564) |
| #567 | Wildfires from NASA FIRMS (#409 to #411). Still needs one run with a real key |
| #574 | Release rehearsal reads check results last |
| #576 | Rendering work counted at Full and Lite (#448), mode sound (#377), decisions on ISS passes (#407) and disaster feeds (#415) |
| #579 | Running version in Settings (#578) |

These are not in a release yet. [Draft notes](./docs/release-notes/next.md).

## In progress

- #408 ISS passes: next visible pass and the real 90-minute track.

## Ready to pick up

| Priority | Issue | Note |
|---|---|---|
| P3 | #581 Storms and floods: collector | From GDACS ([ADR-415](./docs/adr/ADR-415.md)). Architect review |
| P3 | #582 Storms and floods: markers and settings | After #581. UX review |

## Waiting

| Waiting for | Issues |
|---|---|
| Raspberry Pi setup (#540) | #434, #437, then sweep (#360) and phosphor (#362) |
| Apple Developer signing (#533) | Anything involving the macOS app |
| A computer with a real GPU | #549 |
| Upstream support in lint tools | TypeScript 7 (#336), eslint 10 (#496) |

## Found while updating the documents, not filed

- The installed app has no way to enter API keys.
- The map has a dark straight line across the Sahara that is not a border.

## Tracker housekeeping

Every story is done under features #351, #352, #353, #354, #355, #357, #358, #359, #361, #363, #364, #365, #366, #367 and #368, but the features are still open. They can be closed once the owner is happy with them.
