# Fielding

A toolkit for the curious.

A local-first browser toolkit for exploring physical devices, signals and environmental conditions.

## Development

Use Node 24 and Chromium. Run `npm ci`, then `npm run dev` and open the displayed origin under /fielding/. Run `npm run lint && npm run check && npm test && npm run build`. Set CHROME_PATH if Chromium is outside /usr/bin/chromium. Vite handles modules and static output, Biome formats and lints, and Playwright Core tests with installed Chromium. There are no runtime packages.

Select GitHub Actions as the Pages source before merging to main. CI deploys dist after verification. The workflow and tooling follow stephencoe/geo-lab (437c2d7). Audio instruments adapt the DSP, canvas plots and tone generator from [Stephen Coe’s Audio Lab](https://github.com/stephencoe/audio-lab/tree/5a7eb04).

## Audio

Open Audio and press Start for a live waveform, spectrum and rolling spectrogram. Select 2 kHz, 8 kHz or the full band. The strongest FFT bin above −85 dBFS from 20 Hz up is a frequency estimate, not necessarily pitch. Microphone processing and bandwidth vary by device. RMS uses a −160 dBFS floor for silence. Readings are relative and cannot establish environmental SPL.

Save reading keeps RMS, dominant frequency (or null), sample rate and FFT size. Waveforms stay in memory. The independent tone generator starts at gain 0.02 and caps gain at 0.1. Keep speaker volume low and avoid headphones. Stop all, navigation or hiding the page releases both instruments.

## Bluetooth workbench

From Explore → Bluetooth, use Start for the quick chooser or **Open Bluetooth workbench** for the full read-only tools. The workbench runs under `/fielding/bluetooth/`. See the [Bluetooth guide](docs/bluetooth.md) for permissions, capture formats, Android checks and storage controls.

## Privacy and scope

Use HTTPS or localhost. Browser, OS and site policies can hide APIs. Use the labelled controls to request access for one instrument. Bluetooth selection may leave a browser grant. Stop cannot dismiss the system chooser, but discards its result. Revoke grants in browser settings. Fielding persists the theme, saved captures and Bluetooth profiles. Favouriting or ignoring a device saves a profile. Observing it again updates the profile. No analytics, backend or sensor uploads. The initial live checks do not cover full lab parity. Use Save reading to keep the latest fix, selected device name or relative level in IndexedDB. Each Start creates a session ID. Name a session on first save or select a previous one to combine readings across labs. In Captures, filter by session and scrub through matching observations in chronological order without reopening sensors. CSV exports the filtered rows, with units in payload keys and text formula prefixes escaped. The timestamp records when Fielding received the reading. No raw audio is retained. Search and delete from Captures. Browser site data removal also erases captures. Other apps on the same Pages origin can access this storage.

Export one snapshot as JSON or YAML 1.2 (JSON syntax). Import supports Fielding v1 and v2 files up to 1 MiB, with confirmation and duplicate ID rejection. Source labels are self-reported. Keep location and device information private. Older snapshots acquire a blank session name on read. The original IndexedDB records remain unchanged.

## Android Chrome checklist (physical verification pending)

- Check both themes, narrow portrait and landscape, keyboard focus and text zoom.
- Deny and grant each permission. Cancel the Bluetooth chooser, then select an authorised peripheral. Verify no GATT connection.
- Compare quiet and loud relative microphone levels. Stop, navigate and background the page. Verify the microphone indicator clears and resuming requires Start.
- Outdoors verify coordinates, accuracy, missing altitude and location shutdown. Inspect network traffic and storage for accidental persistence or transmission.

## Transfer existing observations

Use Geo Lab’s JSON export or BLE Lab’s catalogue export. In Fielding, open Captures and select the file. Check the record count and scope before confirming. Keep your original backup. Nothing reads a sibling application’s database.

- Geo Lab v1 imports saved surveys, using survey time, bearing and original reference. Sensor samples remain in the source file.
- BLE Lab v4 imports saved profiles using last-seen time. Favourites and ignored states are historical metadata. No grants transfer, no connections start and no device state changes. Scan and experiment logs are outside this format.
- The importer retains the original record as inert JSON, including any coordinates, identifiers and notes. CSV and JSON exports can contain this material. Treat source claims as unverified.
- Files are limited to 1 MiB and 500 records. A malformed row, oversized converted record or duplicate ID cancels the whole batch. Identical legacy records use the same ID on repeat import. Changed records can create new observations. Delete individual captures in Captures.
