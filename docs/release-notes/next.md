# Notes for the next release

Draft of the GitHub release text for the work merged since v0.3.0 (PRs #545 to #576, the running version, ISS passes, and storms and floods). Nothing here is published. These are new features, so the version should be **0.4.0**.

Before publishing, check the known limits against the open issues, add fixes merged since, replace `v0.4.0` if another version is chosen, and follow [`RELEASE.md`](../RELEASE.md). Copy everything below the line.

---

World Pulse now tells you what matters, whether it is unusual, and puts on a show when nobody is watching. For 64-bit Intel/AMD Linux.

**Download:** use the AppImage for unattended displays, because it updates itself in place. Updates to the .deb may ask for an administrator password.

## Your display will behave differently

These things are on by default after this update. The first three can be changed or turned off in Settings.

- **Critical event alerts:** an event of severity 7 or higher dims the panels and holds the globe on it for 45 seconds.
- **Showtime:** after 30 seconds without input, the display cycles through four scenes. Any input stops it and brings your own modes back.
- **The Mode Deck shrinks** to a strip of lights after 6 seconds without input.
- **The globe starts where you are,** or in your time zone if your location is not available, and turns to the featured event after 15 seconds.
- **Events stay until something more relevant replaces them** on the same continent. Historical sites take turns, a few at a time.
- **Event Rate, By Type and Severity count everything that happened**, not only the events on the globe.
- **Serious cyclones and floods appear on the globe,** and a Red one sets off a critical alert. Mute either in Settings.

## New

- **Now versus normal:** Baselines mode (key 7) compares the last 24 hours of earthquakes, Kp index and volcano alerts with the median day of the past 30. It needs 7 days of history first, or 14 for volcanoes, and shows its progress until then.
- **Space weather:** Space Wx mode (key 8) shows the Kp index with its storm level, solar wind, magnetic field and solar flares, live from NOAA. No key needed.
- **Aurora that follows the conditions:** the zone on the globe grows toward the equator as Kp rises, around the magnetic pole.
- **See the space station:** the ISS panel counts down to the next pass you can see from your location, up to 48 hours ahead, and says where to look. Set your location in Settings. The globe shows the station's real path for the next 90 minutes. Data from NASA, no key needed.
- **Tropical cyclones and floods:** the ones rated Orange or Red by GDACS, worldwide, with their own symbols. No key needed. Often there are none.
- **Wildfires:** Fires mode (key 9) shows heat seen by NASA satellites in the last 24 hours as amber squares. Click one for details. It needs a free key, set as `FIRMS_MAP_KEY`.
- **Modes say what is missing:** a mode without its data source shows NO KEY or NO DATA instead of turning on with nothing to see.
- **Scenes:** Ambient, Analyst, Cinema and Storm switch a whole set of modes at once (keys Q, W, E and R).
- **Preview a mode** by holding its key or chip. It reverts when you let go.
- **Display quality setting:** Auto, Full or Lite.
- **Sound when a mode changes:** a short rising or falling tone. Off until you turn it on in Settings.
- **Alert drill:** see what an alert looks like, from Settings.
- **Running version:** at the foot of Settings.

## Fixed

- The volcano layer works again with the current USGS feed.
- The featured event now moves on every 60 seconds, and the globe turns to each one.
- Times are shown in UTC, and historical sites show their own date.
- In portrait, header panels no longer cover the widgets, and the callout stays readable.
- An alert that is still in force no longer chimes on every update.
- A source that can't be reached at startup is tried again within 5 minutes. Hourly sources used to wait an hour.
- Event history survives clock errors, a damaged file and a deleted file.
- Panels, buttons and the ticker have their intended spacing.
- The battles of Thermopylae and Marathon are dated BC.
- The web version opens from other devices on your network, not only on the machine that runs the server.

## Known limits

- Weather, headlines and wildfires need API keys, set as `OPENWEATHER_API_KEY`, `NEWSAPI_KEY` and `FIRMS_MAP_KEY` in the environment that starts the app.
- Wildfire data is about 3 hours old, and farm burning, gas flares and volcanoes show up too.
- Cyclones are updated about every 6 hours, and floods can be a week behind; both show when they were last updated. They are for information, not for safety decisions.
- ISS passes depend on a file that NASA publishes every few days without a fixed schedule. The panel shows its age, and hides the countdown when it runs out.
- The contents of the four scenes may still change.
- Not yet tested on a Raspberry Pi. macOS and Windows packages are not available.

**Undo:** the app does not downgrade itself. To go back, install the v0.3.0 file by hand; your settings and history are kept. A running v0.3.0 will be offered this version again.

Full list: https://github.com/dadadan23/world-pulse/blob/v0.4.0/CHANGELOG.md
