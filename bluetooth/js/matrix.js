import { compareRows, evidence, audit as exposure, flags, statuses } from "./evidence.js";
import { capabilities } from "./scanner.js";

const $ = (key) => document.getElementById(key);
const browser = [],
  sessions = new Map();
let selected = "",
  saved,
  experimentFor,
  dirty = true;
const get = (key) => (key ? (sessions.get(key) ?? []) : browser);
export const evidenceFor = (key) => get(key).slice();
export function add(key, cap, status, operation, extra) {
  const e = evidence(key, cap, status, operation, extra);
  const events = get(key);
  if (key) sessions.set(key, events);
  if (
    key &&
    extra?.latencyMs != null &&
    [
      "connect",
      "getPrimaryServices",
      "getCharacteristics",
      "getDescriptors",
      "readValue",
      "startNotifications",
      "stopNotifications",
      "watchAdvertisements",
    ].includes(operation)
  ) {
    add("", `Execution · ${operation}`, status, operation, {
      error: extra?.error,
      latencyMs: extra?.latencyMs,
      decoded: "See selected device evidence for details",
    });
  }
  if (status === "not-tested" && events.some((item) => item.capability === cap)) return;
  events.push(e);
  // Keep repeated traffic from evicting discovery evidence.
  const matching = events.filter((item) => item.capability === cap);
  if (matching.length > 12) events.splice(events.indexOf(matching[0]), 1);
  if (events.length > 1500) events.shift();
  dirty = true;
  return e;
}
export async function track(key, cap, operation, task, describe = () => ({}), context = {}) {
  const start = performance.now();
  const elapsed = () => Math.round(performance.now() - start);
  try {
    const result = await task();
    add(key, cap, "verified", operation, {
      ...context,
      ...describe(result),
      latencyMs: elapsed(),
    });
    return result;
  } catch (error) {
    add(key, cap, "failed", operation, {
      ...context,
      error,
      latencyMs: elapsed(),
    });
    throw error;
  }
}
export function clearSessions() {
  sessions.clear();
  options();
  dirty = true;
}
export function focusDevice(key, device) {
  selected = key;

  $("against").value = "";
  if (key) {
    if (!sessions.has(key)) {
      for (const capability of [
        "connect",
        "watchAdvertisements",
        "getPrimaryServices",
        "Pairing prompt",
      ])
        add(key, capability, "not-tested", "No observation", {
          provenance: "Workbench",
        });
    }
    for (const item of ["MAC address", "Link encryption", "Device authentication"])
      if (!get(key).some((e) => e.capability === item))
        add(key, item, "unknown", "Not exposed", {
          provenance: "Browser boundary",
        });
    add(key, "Identity", "observed", "Device selection", {
      decoded: {
        name: device?.name ?? null,
        label: saved.get(key)?.label ?? null,
        confirmed: saved.get(key)?.confirmed ?? false,
        identity: saved.get(key)?.identity ?? [],
        room: saved.get(key)?.room ?? null,
        profileUUIDs: saved.get(key)?.uuids ?? [],
      },
      provenance: "Browser and local profile",
    });
  }
  for (const [k, v] of Object.entries(capabilities(navigator.bluetooth, device)))
    add("", `API · ${k}`, v ? "declared" : "unsupported", "Feature detection", {
      decoded: v,
      provenance: "Browser",
    });
  options();
  render();
}
export function options() {
  const menu = $("against"),
    before = menu.value;
  menu.replaceChildren(new Option("No comparison", ""));
  for (const [key, events] of sessions) {
    if (key !== selected && events.length)
      menu.add(new Option(`Live · ${saved.get(key)?.label || key.slice(-8)}`, key));
  }
  for (const profile of saved.values())
    for (const s of profile.snapshots ?? [])
      menu.add(
        new Option(
          `${profile.label} · ${s.label} · ${new Date(s.time).toLocaleString()}`,
          `saved:${s.time}`,
        ),
      );
  menu.value = before;
  if (menu.selectedIndex < 0) menu.selectedIndex = 0;
  dirty = true;
}
function snapshot() {
  const value = $("against").value;
  if (sessions.has(value)) return { events: get(value) };
  return [...saved.values()]
    .flatMap((p) => p.snapshots ?? [])
    .find((s) => `saved:${s.time}` === value);
}
function sources() {
  const scope = $("scope").value;
  return {
    version: 1,
    scope,
    events: get(scope === "Browser" ? "" : selected),
    comparison: scope === "Browser" ? null : snapshot(),
  };
}
const stringify = (x) => JSON.stringify(x, null, 2);
function label(e) {
  if (!e) return "Unknown · no evidence";
  const value = e.error?.message ?? e.decoded?.value ?? e.raw ?? e.decoded;
  return e.status + (value == null ? "" : ` · ${JSON.stringify(value).slice(0, 100)}`);
}
function writable(e) {
  return flags.some((k) => k.toLowerCase().includes("writ") && e.decoded?.[k] === true);
}
function render() {
  dirty = false;
  const { scope, events, comparison } = sources();
  $("against").disabled = scope === "Browser";
  $("subject").textContent =
    scope === "Browser"
      ? "This browser"
      : saved.get(selected)?.label || selected || "Choose a device in the catalogue";
  const audit = scope === "Audit";
  $("audit").textContent = audit
    ? "Exposed data and access outcomes. A declared write flag does not establish unauthenticated access. Browser permission does not establish device authentication. Pairing and link encryption remain unknown unless independently observed."
    : "";
  const info = exposure(events);
  if (audit)
    $("audit").prepend(
      info.exposed.length +
        " fields exposing bytes · " +
        info.writable.length +
        " declared writable · " +
        info.denials.length +
        " denied · Pairing prompt: " +
        info.pairingPrompt +
        ". ",
    );
  const wanted = $("state").value,
    query = $("search").value.toLowerCase();
  const container = $("rows");
  const focused = container.contains(document.activeElement) ? document.activeElement : null;
  const focusedKey = focused?.closest("details")?.dataset.key;
  const expanded = new Map(
    [...container.querySelectorAll("details[open]")].map((d) => [
      d.dataset.key,
      d.querySelector("pre")?.scrollTop,
    ]),
  );
  const fragment = document.createDocumentFragment();
  let count = 0;
  const rows = compareRows(events, comparison?.events ?? []);
  if (audit)
    rows.sort((a, b) => Number(b.current.some(writable)) - Number(a.current.some(writable)));
  for (const { key, current, other, change } of rows) {
    const all = [...current, ...other];
    const matches = (e) =>
      (!wanted || e.status === wanted) &&
      (!query || JSON.stringify(e).toLowerCase().includes(query));
    if (!all.some(matches)) continue;
    const row = document.createElement("details"),
      title = document.createElement("summary"),
      heading = document.createElement("strong");
    row.dataset.key = key;
    heading.textContent = key + (audit && all.some(writable) ? " · writable declared" : "");
    title.append(heading);
    for (const [prefix, items] of comparison
      ? [
          ["Current", current],
          [`Reference · ${change}`, other],
        ]
      : [["", current]]) {
      const e = items.findLast(matches) ?? items.at(-1);
      const tag = document.createElement("span");
      tag.dataset.status = e?.status ?? "unknown";
      tag.textContent = (prefix ? `${prefix} · ` : "") + label(e);
      title.append(tag);
    }
    row.append(title);
    const reveal = () => {
      if (!row.open || row.children.length > 1) return;
      const pre = document.createElement("pre");
      pre.textContent = stringify({
        current,
        reference: comparison ? other : undefined,
      });
      row.append(pre);
      const related =
        experimentFor(selected)?.events.filter((e) =>
          current.some((item) =>
            Object.keys(e.values).some(
              (path) =>
                item.capability.endsWith(` · ${path}`) ||
                (path.startsWith("ad/") && item.capability === path.slice(3).replace("/", " · ")),
            ),
          ),
        ) ?? [];
      if (related.length) {
        const timeline = document.createElement("pre");
        timeline.textContent = stringify(
          related.map(({ kind, time, note }) => ({ kind, time, note })),
        );
        row.append("Related experiment events", timeline);
      }
      const link = document.createElement("a");
      link.href = "#experiments";
      link.textContent = "Open experiment timeline";
      row.append(link);
      if (comparison?.experiment) {
        const past = document.createElement("pre");
        past.textContent = stringify(comparison.experiment);
        row.append("Saved experiment", past);
      }
    };
    row.ontoggle = reveal;
    if (expanded.has(key)) {
      row.open = true;
      reveal();
    }
    fragment.append(row);
    count++;
  }
  container.replaceChildren(fragment);
  for (const d of container.querySelectorAll("details[open]"))
    d.querySelector("pre").scrollTop = expanded.get(d.dataset.key);
  if (focusedKey) {
    const replacement = [...container.children].find((row) => row.dataset.key === focusedKey);
    replacement?.querySelector(focused.localName)?.focus({ preventScroll: true });
  }
  $("rowCount").textContent = count
    ? `${count} capabilities · expand for evidence`
    : events.length
      ? "No matches. Check your status and search filters."
      : "Select a device to see evidence.";
}
export function initMatrix(profiles, save, download, experiment) {
  saved = profiles;
  experimentFor = experiment;
  for (const state of statuses) $("state").add(new Option(state, state));
  for (const key of ["scope", "state", "search", "against"]) $(key).oninput = render;
  setInterval(() => {
    if (dirty && !document.hidden && $("matrix").getClientRects().length) render();
  }, 1000);
  const notice = (text) => ($("notice").textContent = text);
  $("capture").onclick = async () => {
    const p = saved.get(selected);
    if (!p || $("scope").value === "Browser") return notice("Select a labelled device first.");
    const entry = {
      time: Date.now(),
      label: $("revision").value.trim() || "Session",
      events: [...get(selected)],
      experiment: experimentFor(selected),
    };
    try {
      await save({
        ...p,
        snapshots: [...(p.snapshots ?? []), entry].slice(-5),
      });
      options();
      notice("Saved locally · latest five snapshots retained.");
    } catch (e) {
      notice(e.message);
    }
  };
  $("pairing").onclick = () => {
    if (!selected || $("scope").value === "Browser") return notice("Select a device first.");
    add(selected, "Pairing prompt", "observed", "Manual report", {
      provenance: "User report",
      decoded: "Prompt seen",
    });
    notice("Prompt recorded. Pairing outcome unknown.");
  };
  $("json").onclick = () =>
    download("matrix", {
      ...sources(),
      experiment: $("scope").value === "Browser" ? null : experimentFor(selected),
    });
  $("report").onclick = () => {
    const { scope, events, comparison } = sources();
    const lines = compareRows(events, comparison?.events ?? []).map(
      ({ key, current, other, change }) =>
        key +
        " — " +
        label(current.at(-1)) +
        (comparison ? ` | reference ${label(other.at(-1))} (${change})` : ""),
    );
    download(
      "matrix",
      [
        `${scope} · Fielding Bluetooth`,
        new Date().toISOString(),
        $("subject").textContent,
        "Browser permissions limit visibility. Unknown does not mean absent.",
        $("audit").textContent,
        ...lines,
      ].join("\n"),
    );
  };
  for (const key of ["MAC address", "Raw over-the-air packets", "Link encryption"])
    add("", key, "unknown", "Not exposed by Web Bluetooth", {
      provenance: "Browser boundary",
    });
  add("", "Background collection", "unsupported", "Visibility policy", {
    decoded: "Stop on hidden",
    provenance: "Workbench",
  });
  for (const op of ["getAvailability", "getDevices", "requestDevice", "requestLEScan"])
    add("", op, "not-tested", "No observation");
  track(
    "",
    "Bluetooth permission",
    "permissions.query",
    async () => {
      if (!navigator.permissions?.query)
        throw Object.assign(Error("Permissions API absent"), {
          name: "Absent",
        });
      try {
        return await navigator.permissions.query({ name: "bluetooth" });
      } catch (e) {
        if (e instanceof TypeError) throw new DOMException(e.message, "NotSupportedError");
        throw e;
      }
    },
    (p) => ({
      decoded: p.state,
      status: p.state === "denied" ? "denied" : "observed",
    }),
    { provenance: "Permissions API" },
  ).catch(() => {});
}
