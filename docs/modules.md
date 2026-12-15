# Adding a lab

The shell owns hash navigation, status presentation and one AbortController per run. The registry in src/core.ts maps stable IDs to Explore cards and routes. Metadata is trusted source code. Keep sensor values in textContent.

1. Declare any additional API in features. Register a unique lowercase ID, title, description, permission, guidance, required and optional APIs, versioned schema name and lazy load function in labs. Reserve explore, captures, settings and capabilities.
2. Export async start(report, signal, panel) from src/labs. Invoke gesture-bound APIs before awaiting other work. Declare source and a strict payload validator in the registry. Report a display string and structured payload with explicit units. Pass null for an interruption. Use selection for one-shot chooser results. Reject on failure. Attach cleanup before acquisition and check signal.aborted after awaits.
3. Add deterministic Playwright cases for success, denial, cancellation, late delivery and cleanup. Update the inventory assertion and check the production subpath.

Optional mount(panel, setActive) installs controls before Start. Report auxiliary activity such as tone playback with setActive. Return an idempotent function to stop it on navigation, stop or backgrounding.

Future NFC or camera readers can follow the same consent pattern. Motion, vibration and environmental labs should bound buffers and include units. USB, serial and ESP32 sources need transport-specific provenance. For comparison and replay, retain original timestamps and shared session IDs, validate each schema and render without opening a live device. No runtime dependency on Hearth is required.

A lab with its own document may set workbench to a relative directory and add its HTML entry to vite.config.ts. Register additionalCaptures for each extra schema with a source and payload validator. If jsonField is supplied, validate that field as bounded JSON before allowing inspection. Use the shared capture editor to keep session selection and persistence consistent.
