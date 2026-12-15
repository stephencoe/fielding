# Fielding Geo

Adapted from [Stephen Coe’s Geo Lab](https://github.com/stephencoe/geo-lab/tree/437c2d7), including the original math and Chromium tests. Open Explore → Geo → Open Geo workbench. Use HTTPS or localhost.

The five workbench tabs share live sensors. Leaving or hiding the document stops acquisition. Use Survey → Add to Captures to make a separate portable copy with the original timestamp and reference. Repeated copies of an unchanged survey are rejected. Editing or clearing a survey leaves those copies intact. Import an existing Geo Lab file through the Survey tab for editing, or through Captures for read-only inspection. Keep backups before clearing.

## Permissions and data

- Enable sensors requests precise location and starts compatible orientation, motion and Generic Sensor APIs. Permissions offers individual controls. Stop ends active acquisition. Screen orientation remains observable. Revoke grants in site settings. Missing values display as dashes or null. Waiting means the API has yet to supply an event. Hardware presence and permission cannot always be queried separately. Chrome provides no standard pressure API.
- Measurements stay in memory except named captures stored in the fielding.surveys IndexedDB database for this browser origin. Inspector retains 3,000 events, displays the latest 30 matching the filter and estimates rate over the last 100 per source. Pause freezes the raw buffer only. Position keeps the latest 2,000 fixes until the next session or reload. Browser eviction or private mode can remove saves.
- Survey and Inspector export **geo-lab/v1** with surveys, samples, units and position source. Captures record epoch milliseconds, bearing, circular dispersion, count, confidence label, source, reference, notes and the latest fix under 30 seconds old or null. The versioned envelope is independent of Hearth. YAML uses YAML 1.2 JSON flow syntax with a document marker. Import appends surveys from either native export, ignoring event history. CSV contains raw time-series rows with nested vectors encoded as JSON. Clipboard and downloaded files can contain precise locations. Clear all removes the Geo surveys and reloads, leaving exported copies under your control.
- Only a consented terrain lookup sends coordinates outside the app. [Open-Meteo elevation](https://open-meteo.com/en/docs/elevation-api) receives the point and, for profiles, halfway and full-distance points along eight great-circle bearings. It also sees normal network metadata. Data attribution: Open-Meteo, Copernicus DEM GLO-90. Heights use EGM2008 and may include buildings or trees. Geolocation altitude is specified relative to WGS84 ellipsoid and may vary by platform. Grade is endpoint height change divided by distance. Shorter offsets can share a grid cell. Openness does not establish wind conditions.

## Implementation and limits

TypeScript modules separate sensor acquisition (sensors.ts), calculations and schema validation (math.ts), terrain and solar controls (environment.ts), SVG and canvas (visual.ts), and DOM coordination (app.ts and ui.ts). The layout follows BLE Lab's dark panels, system fonts and hash navigation. Rendering samples live state at 5 Hz.

- Position uses high-accuracy watches, inverse squared accuracy weights floored at 1 m and a spherical vector mean. Best fix is the smallest reported radius. RMS distance from the estimate measures spread, not absolute accuracy. Correlated or systematic errors persist.
- For a flat device the compass uses screen angle minus alpha, or WebKit compass heading plus screen angle. Absolute events take priority. Standard events do not reliably identify true versus magnetic north. Relative zero is arbitrary. Beta and gamma are device pitch and roll. GPS movement heading is separate. The faded idle needle is a placeholder. A three-second circular window gives the mean and circular standard deviation in degrees. Quality flags include fewer than five samples, tilt above 30° or dispersion above 10°. Stable only describes repeatability. Opposing walls outside 180° ±20° receive a warning. No declination or tilt compensation is applied.
- Solar position uses the low-precision [Astronomy Answers](https://aa.quae.nl/en/reken/zonpositie.html) equations as used by SunCalc, checked against the [NREL SPA](https://www.nrel.gov/docs/fy08osti/34302.pdf) reference example. One-minute samples approximate sunrise and sunset at −0.833° and façade intervals at positive elevation with incidence below 90° from a vertical wall's outward normal. Missing crossings can occur in polar regions. Times follow the device time zone even for remote points. Compare only true-aligned bearings. Relative or unknown references make periods illustrative. No weather, vegetation or shadow modelling.

## Manual Android Chrome checklist

Use a physical phone over HTTPS. Keep real measurements and exports out of Git.

- [ ] Deny, then grant precise location and motion. Compare capability states with site settings and check stop/restart.
- [ ] Outdoors, run 15, 30, 60 and 120 second sessions. Compare sample ages, best fix, spread and estimate. Check null altitude, speed and movement heading at rest.
- [ ] Rotate flat through north and across portrait/landscape. Compare to a calibrated reference away from metal. Tilt and move rapidly to check warnings.
- [ ] Capture opposing façades and a custom point. Verify repeat, edit, delete, inconsistency warnings and persistence after reload.
- [ ] Check local sunrise, sunset, seasonal path and wall incidence. Verify no external request before consent, then check point and distance profiles with a non-sensitive test location.
- [ ] Inspect event rates, pause/resume, filter and bounded retention. Check clipboard, JSON/YAML roundtrip, CSV and clearing. Test dark/light modes and background/resume behaviour.
