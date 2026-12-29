# Success measures

The [PRD](../prd/PRD-world-pulse.md) (section 5) says how we know World Pulse is good. This report checks a pull request or a release against those measures.

| When | Where to find the report |
|---|---|
| Pull request | One comment, updated on every push. Dependabot pull requests have it in the CI run summary only |
| Release rehearsal | Summary of the **Release** run (Actions > Release > Run workflow), before anything is published |
| Release | `success-measures.md` on the GitHub release |
| Any branch | Actions > Success Measures > Run workflow |
| Your machine | `npm run build:renderer && npm run measures`, which writes `measures-report/` |

It never blocks a merge or a release. If the rendering work can't be counted, for example because two canvases draw at once, the report says so and that step shows as failed, but the check still passes.

## What is automatic, and what is not

| Measure | Checked automatically | Still needs you |
|---|---|---|
| Quality gate | Results of the CI checks for the commit | Nothing |
| Unattended run | The real server and page with synthetic updates: 1 day's worth on a pull request, 7 on a release. Looks for growing memory and page elements, crashes, reloads and errors | A real 7-day run |
| Alert load | Alerts a week, from replaying the same 91 days of real earthquakes, and Red cyclones and floods, through the app's alert rules | Whether people keep alerts on. The target of 7 a week does not count geomagnetic storms or volcanoes |
| Frame rate | Draw calls, triangles, shader programs, textures and post-processing passes at Full and Lite quality, against [SPEC-384](../specs/SPEC-384.md) section 3 | Frame rate on real hardware (#434, #540, #549) |
| Glance test | Nothing | People |
| 60-second test | Nothing | People |

**Not measured is not a pass.** An automatic check can raise a concern, but only a recorded result can meet one of the measures that need people, hardware or time.

Limits of the automatic checks:

- The simulated run speeds up the updates and the clock, but not timers. It finds leaks that grow with updates, not ones that grow with real time. It does not cover live feeds, Electron, graphics memory or a real GPU.
- The alert replay has no geomagnetic storms or volcanoes, because their sources keep no history. It uses today's reviewed magnitudes, not the first estimates a display would have received. GDACS keeps only the latest state of each cyclone or flood, so each Red one counts as one alert at its start. The real load is somewhat different.

## Running the ones that need you

- **60-second test:** show the running display to someone who has not seen it. After 60 seconds, ask what it looks like. Do not mention NASA or films. Pass: they do.
- **Glance test:** someone stands 3 metres away with their back to the display. They turn round and have 5 seconds to name the most important event. Pass: it is the featured event or the alert on screen.
- **Unattended run:** note the start time and `memory.heapUsed` from `/health`, then leave the display alone for 7 days. Pass: `uptime` in `/health` covers all 7 days, the page never reloaded, and memory levelled off.
- **Frame rate:** follow the on-device procedure in [`scripts/perf/README.md`](../../scripts/perf/README.md).
- **Alert load:** after a few weeks of use, ask whether alerts are still on.

## Recording a result

Add an entry to [`results.json`](./results.json) and commit it. A release report counts only results with that release's version, so test the release candidate and record its version number.

```json
[
  {
    "measure": "glance",
    "version": "0.4.0",
    "date": "2027-01-15",
    "passed": true,
    "note": "4 of 5 people, 55 inch TV, 3 metres"
  }
]
```

`measure` is one of `first-impression` (the 60-second test), `glance`, `frame-rate`, `unattended-run` or `alert-load`. The repository is public, so leave names out of the note.
