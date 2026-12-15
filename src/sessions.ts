import type { Snapshot } from "./captures.ts";

export function sessionLabel(item: Snapshot) {
  return `${item.sessionName || "Session"} · ${item.session.slice(0, 8)}`;
}
function cell(value: unknown) {
  const text = String(value ?? "");
  const escaped = typeof value === "string" && /^\s*[=+@-]/.test(text) ? `'${text}` : text;
  return `"${escaped.replaceAll('"', '""')}"`;
}
export function csv(items: Snapshot[]) {
  const keys = Array.from(new Set(items.flatMap((item) => Object.keys(item.payload)))).sort();
  const columns = [
    "session",
    "sessionName",
    "id",
    "timestamp",
    "lab",
    "schema",
    "provenance",
    "name",
    "notes",
    "tags",
  ] as const;
  return [
    [...columns, ...keys.map((key) => `payload.${key}`)],
    ...items.map((item) => [
      ...columns.map((key) => item[key]),
      ...keys.map((key) => item.payload[key]),
    ]),
  ]
    .map((row) => row.map(cell).join(","))
    .join("\r\n");
}

export function replay(items: Snapshot[]) {
  const panel = document.createElement("div");
  panel.className = "replay";
  panel.innerHTML =
    '<strong>Replay saved readings</strong><p>Oldest first · Use the slider to step through saved observations.</p><input type="range" aria-label="Replay position" min="0" value="0"><output></output><pre></pre>';
  const [slider, caption, data] = [
    panel.querySelector("input"),
    panel.querySelector("output"),
    panel.querySelector("pre"),
  ];
  if (!slider || !caption || !data) return panel;
  slider.max = String(items.length - 1);
  slider.disabled = items.length === 1;
  const show = () => {
    const index = slider.valueAsNumber;
    const item = items[index];
    caption.textContent = `${index + 1} / ${items.length} · ${item.name} · ${item.timestamp}`;
    data.textContent = JSON.stringify(item.payload, null, 2);
  };
  slider.oninput = show;
  show();
  return panel;
}
