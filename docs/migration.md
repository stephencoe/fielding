# Migration ledger

Reviewed stephencoe's public lab repositories and their open issue/PR lists. No open PRs surfaced. Recheck before each port. All five use Pages. Only Geo has an application build. Short hashes below pin the comparison sources. No standalone licence files were found. Retain authorship, references and notices and resolve reuse rights before importing third-party material.

| Source | Parity criteria and reuse targets | Fielding status |
| --- | --- | --- |
| [ble-lab](https://github.com/stephencoe/ble-lab/tree/f772496) master | Static ES modules, Node CI. Retain scanner, advertisements, RSSI and identity history, chooser grants, favourites, ignore list, authorised GATT services, descriptors, reads, notifications, profiles, comparisons, experiments, replay and raw exports. Carry all five test files (28 baseline tests passed). | Pending. Keep advertised, permitted and observed evidence separate. |
| [audio-lab](https://github.com/stephencoe/audio-lab/tree/5a7eb04) main | Static JS, no suite. Reuse dsp.js RMS and strongest FFT bin, waveform, spectrum, microphone and low gain generator. Test silence, synthetic tones and hidden-page shutdown. | Pending. master eeb0767 only has documentation. dBFS is relative and peak frequency may differ from pitch. |
| [geo-lab](https://github.com/stephencoe/geo-lab/tree/437c2d7) main | TypeScript/Vite, Biome and Playwright CI. Reuse sensors, math, environment and visual modules plus both tests. Check timed fixes, altitude, circular stability, orientation reference, survey edits, opposing walls, eight-direction terrain and seasonal solar paths. | Pending. Require coordinate consent, preserve NREL and Astronomy Answers references and distinguish geometric estimates from weather. |
| [nfc-lab](https://github.com/stephencoe/nfc-lab/tree/5c76739) master | Static JS, NDEF records, bounded history, export and confirmed writes. No suite. | Future reader candidate. Exclude writes from initial scope. |
| [terma-lab](https://github.com/stephencoe/terma-lab/tree/bd60918) master | Static JS, no suite. Preserve protocol.js provenance from kumalg/terma-blue-line-hass. Discovery, bonding, temperature, mode and on/off verified upstream. Timer encoding, target and room mode remain experimental. | Future explicit read-only profile. Keep control commands out. |

[BLE issue 8](https://github.com/stephencoe/ble-lab/issues/8) is open. Compare feature/guided-diagnostics at 8c33796 against master before porting. Preserve cancellation, bounded runs and evidence provenance. Any reconnect or sampling operation requires explicit control.

## ADR 1 — Keep the shell independent

Use Geo's development tooling and CI pattern with no runtime packages. Hash routes work on Pages without rewrites. Register modules declaratively and lazy-load views. Share permission presentation, cleanup, bounded history and inspectors. Keep browser drivers, decoders and sampling logic inside labs. Hearth stays independent.

## ADR 2 — Portable observations

Use a Fielding-specific IndexedDB database. Each envelope carries a version, lab and schema, ID, session ID, UTC timestamp, provenance and validated payload. Share a session ID across related observations without synchronising sensors. Add schema-specific validators before enabling import. Treat even stored data as untrusted. Pages paths can share an origin. Never scan sibling apps' storage. Offer explicit preview and import of BLE IndexedDB v4 exports and Geo localStorage bundles with duplicate handling and rollback. Audio remains transient.

Retain all originals through physical verification, export comparison and explicit retirement approval.
