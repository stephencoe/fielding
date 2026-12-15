# Fielding

A toolkit for the curious.

A local-first browser toolkit for exploring physical devices, signals and environmental conditions.

## Development

Use Node 24 and Chromium. Run `npm ci`, then `npm run dev` and open the displayed origin under /fielding/. Run `npm run lint && npm run check && npm test && npm run build`. Set CHROME_PATH if Chromium is outside /usr/bin/chromium. Vite handles modules and static output, Biome formats and lints, and Playwright Core tests with installed Chromium. There are no runtime packages.

Select GitHub Actions as the Pages source before merging to main. CI deploys dist after verification. The workflow and tooling follow stephencoe/geo-lab (437c2d7). The audio level follows the RMS calculation in stephencoe/audio-lab (5a7eb04).

## Privacy and scope

Use HTTPS or localhost. Browser, OS and site policies can hide APIs. Start requests access for one instrument. Bluetooth selection may leave a browser grant. Stop cannot dismiss the system chooser, but discards its result. Revoke grants in browser settings. Only the theme is persisted. No analytics, backend or sensor uploads. The initial live checks do not cover full lab parity. Storage, export and replay are planned in issue #3.

## Android Chrome checklist (physical verification pending)

- Check both themes, narrow portrait and landscape, keyboard focus and text zoom.
- Deny and grant each permission. Cancel the Bluetooth chooser, then select an authorised peripheral. Verify no GATT connection.
- Compare quiet and loud relative microphone levels. Stop, navigate and background the page. Verify the microphone indicator clears and resuming requires Start.
- Outdoors verify coordinates, accuracy, missing altitude and location shutdown. Inspect network traffic and storage for accidental persistence or transmission.
