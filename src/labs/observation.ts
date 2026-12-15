import { editor, snapshot, valid } from "../captures.ts";
import { labs } from "../core.ts";

type Observation = { name: string; events: { capability: string; decoded: unknown }[] };

export function mountObservation(read: () => Observation | null) {
  const lab = labs.find((item) => item.id === "bluetooth");
  const definition = lab?.additionalCaptures?.find((c) => c.schema === "bluetooth-evidence/1");
  const panel = document.getElementById("fieldingCapture");
  const status = document.getElementById("frozen");
  const button = document.getElementById("freeze");
  if (!panel || !button || !status || !lab || !definition)
    throw Error("Missing Bluetooth observation controls");
  const update = editor(panel);
  let session = "";
  const clear = () => {
    session = "";
    update();
    panel.querySelector("form")?.reset();
    status.textContent = "";
  };
  button.onclick = () => {
    const data = read();
    if (!data?.events.length) {
      clear();
      status.textContent = "Select a device first.";
      return;
    }
    if (!crypto.randomUUID) {
      status.textContent = "Saving requires HTTPS or localhost.";
      return;
    }
    session ||= crypto.randomUUID();
    const { name, events } = data;
    const signal = events
      .slice()
      .reverse()
      .find((row) => row.capability === "RSSI")?.decoded;
    const reading = snapshot(lab, session, {
      name,
      rssiDbm: typeof signal === "number" ? signal : null,
      evidence: JSON.stringify(events),
    });
    reading.name = name;
    reading.schema = definition.schema;
    reading.provenance = definition.source;
    if (!valid(reading) || new Blob([JSON.stringify(reading, null, 2)]).size > 1048576) {
      clear();
      status.textContent =
        "Cannot store this observation. Use the workbench export for larger records.";
      return;
    }
    update(reading);
    status.textContent = `${name} · ${events.length} evidence entries frozen at ${new Date(reading.timestamp).toLocaleTimeString()}`;
  };
  return clear;
}
