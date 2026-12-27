# World Pulse: Backlog

**Updated:** 2026-12-27, after PR #557

GitHub issues are the source of truth. This page explains the order. What each item is for is in the [PRD](./docs/prd/PRD-world-pulse.md).

## Shipped since v0.3.0

| PR | What |
|---|---|
| #545 | Baselines, working volcano feed, display quality setting |
| #550 | Critical event alerts, portrait layout and time fixes |
| #552 | Scenes, Showtime, hold to preview, featured rotation |
| #557 | Bug fixes: BC dates (#553), spacing (#554), web version blank on other devices |

These are not in a release yet. [Draft notes](./docs/release-notes/next.md).

## In progress

Decided by the owner on 2026-12-27, being built, no issue yet:

- Start the globe at the viewer's location or region (PRD R2.2).
- Replace live events by relevance on each continent, and rotate historical events (PRD R4.7 and R4.8).

## Ready to pick up

| Priority | Issue | Note |
|---|---|---|
| P2 | #412 to #414 Space weather | Architect review; extends the aurora source |
| P2 | #409 to #411 Wildfires | Architect review; needs a free FIRMS key |
| P2 | #448 CI performance probe | Workflow change, so architect review |
| P3 | #377 Mode sound | Off by default |
| P3 | #407 ISS and #415 disaster-feed spikes | Decide before building #366 and #369 |

## Waiting

| Waiting for | Issues |
|---|---|
| Raspberry Pi setup (#540) | #434, #437, then sweep (#360) and phosphor (#362) |
| Apple Developer signing (#533) | Anything involving the macOS app |
| A computer with a real GPU | #549 |
| Upstream support in lint tools | TypeScript 7 (#336), eslint 10 (#496) |

## Found while updating the documents, not filed

- The installed app has no way to enter API keys.

## Tracker housekeeping

Every story is done under features #351, #352, #354, #355, #357, #358, #359, #361, #363, #364 and #365, but the features are still open. They can be closed once the owner is happy with them.
