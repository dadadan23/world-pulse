# World Pulse: Backlog

**Updated:** 2026-12-28, for the v0.4.0 release

GitHub issues are the source of truth. This page explains the order. What each item is for is in the [PRD](./docs/prd/PRD-world-pulse.md).

## Shipped in v0.4.0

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
| #586 | ISS passes: next visible pass and the real 90-minute track (#408) |
| #591 | Tropical cyclones and floods from GDACS (#581, #582) |

[Release notes](./docs/release-notes/v0.4.0.md).

## In progress

- #594 Release v0.4.0.

## Ready to pick up

| Issue | Priority | Notes |
|---|---|---|
| #593 Enter API keys in Settings in the installed app | P2 | Needs a short ADR, a layout and a security review first |
| #592 Dark straight line across the Sahara and Asia | P3 | Likely cause is in the issue |

Everything else waits for something below, or for a new story.

## Waiting

| Waiting for | Issues |
|---|---|
| Raspberry Pi setup (#540) | #434, #437, then sweep (#360) and phosphor (#362) |
| Apple Developer signing (#533) | Anything involving the macOS app |
| A computer with a real GPU | #549 |
| Upstream support in lint tools | TypeScript 7 (#336), eslint 10 (#496) |

## Tracker housekeeping

Every story is done under features #351, #352, #353, #354, #355, #357, #358, #359, #361, #363, #364, #365, #366, #367, #368 and #369, but the features are still open. They can be closed once the owner is happy with them.
