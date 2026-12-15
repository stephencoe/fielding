import { age } from "./explore.js";

const $ = (key) => document.getElementById(key);
const pages = {
  devices: ["Devices", "Discover nearby devices and revisit saved profiles."],
  inspector: ["Inspector", "Explore observations and authorised services."],
  lab: ["Lab", "Record changes and compare sessions."],
  audit: ["Audit", "Review access outcomes, unknowns and timings."],
  browser: ["Browser", "Check platform support and permission limits."],
};
export function route(hash) {
  const name = hash.replace(/^#/, "");
  const panel =
    {
      experiments: "lab",
      bench: "devices",
      ads: "devices",
      matrix: "inspector",
      top: "devices",
    }[name] ?? name;
  const view = ["profile", "signal", "gatt", "diagnostics"].includes(panel)
    ? "inspector"
    : Object.hasOwn(pages, panel)
      ? panel
      : "devices";
  return {
    view,
    panel,
    scope: view === "audit" ? "Audit" : view === "browser" ? "Browser" : "Device",
  };
}
export function workspace() {
  const { view, panel, scope } = route(location.hash);
  for (const el of document.querySelectorAll("[data-view]")) el.hidden = el.dataset.view !== view;
  for (const el of document.querySelectorAll("[data-panel]"))
    el.hidden = el.dataset.panel !== panel;
  for (const a of document.querySelectorAll("nav a")) {
    if (a.hash === `#${a.closest(".tabs") ? panel : view}`) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  $("page").textContent = pages[view][0];
  $("description").textContent = pages[view][1];
  document.title = `${pages[view][0]} · Bluetooth · Fielding`;
  $("selection").hidden = ["devices", "browser"].includes(view);
  $("choose").hidden = view !== "devices";
  const slot = $(`${scope.toLowerCase()}Matrix`);
  if ($("matrix").parentElement !== slot) slot.append($("matrix"));
  $("scope").value = scope;
  $("scope").dispatchEvent(new Event("input"));
  $("against").closest("label").hidden = scope === "Browser";
  $("capture").hidden =
    $("pairing").hidden =
    $("revision").closest("label").hidden =
      scope === "Browser";
  $("page").focus({ preventScroll: true });
  window.scrollTo(0, 0);
}
export function branch(parent, title) {
  const node = document.createElement("details"),
    summary = document.createElement("summary");
  summary.textContent = title;
  node.append(summary);
  parent.append(node);
  return node;
}
export function raw(parent, title, data) {
  const group = branch(parent, title),
    pre = document.createElement("pre");
  group.ontoggle = () => {
    if (group.open && !pre.textContent) pre.textContent = JSON.stringify(data, null, 2);
  };
  group.append(pre);
}
export function catalogueRow(key, record, profile, device) {
  return (
    record ?? {
      id: key,
      name: device?.name || profile?.label || "Unnamed device",
      rssi: null,
      uuids: profile?.uuids ?? [],
      manufacturerData: {},
      count: 0,
      lastSeen: profile?.lastSeen ?? null,
    }
  );
}
export function signalText(r) {
  return r?.rssi == null ? "No RSSI" : `${r.rssi} dBm`;
}
export function describeDevice(r, p, d) {
  const seen = r?.lastSeen ?? p?.lastSeen;
  return [
    p?.room,
    p ? "Saved" : null,
    p?.state === "favourite" ? "Favourite" : p?.state === "ignored" ? "Ignored" : null,
    p?.confirmed ? "Confirmed" : p ? "Provisional" : null,
    d?.gatt?.connected ? "Connected" : "Disconnected",
    signalText(r),
    seen ? `Last seen ${age(seen)}` : "No observation",
  ]
    .filter(Boolean)
    .join(" · ");
}
export function sessionBar({ scan, waiting, watch, connected, recording, count, hasLink }) {
  $("scanState").textContent = scan ? "Scanning" : waiting ? "Starting…" : "Scan idle";
  $("connection").textContent =
    (connected ? "Connected" : "Disconnected") + (watch ? " · Watching" : "");
  $("recordState").textContent = recording ? `Recording · ${count}` : "Not recording";
  $("start").hidden = scan || waiting;
  $("stop").hidden = !scan && !waiting;
  $("disconnect").hidden = !hasLink;
  $("scanState").classList.toggle("live", scan);
  $("connection").classList.toggle("live", connected || watch);
  $("recordState").classList.toggle("live", recording);
  $("unwatch").hidden = !watch;
  $("watch").disabled = watch;
  $("connect").disabled = connected;
  $("gattEmpty").hidden = !!$("gatt").childElementCount;
}
export function timeline(events, index, event) {
  const menu = $("events");
  menu.replaceChildren(
    ...events.map(
      (e, i) =>
        new Option(`${i + 1} · ${new Date(e.time).toLocaleTimeString()} · ${e.kind} ${e.note}`, i),
    ),
  );
  menu.selectedIndex = index;
  menu.disabled = $("timeline").disabled = !events.length;
  const diff = $("diff");
  diff.replaceChildren();
  if (!events.length) {
    diff.textContent = "No events yet. Start a baseline or import an experiment.";
    return;
  }
  diff.textContent =
    event.kind === "baseline"
      ? `Baseline · ${Object.keys(event.values).length} fields`
      : `${event.diff.length} changed fields since previous event`;
  for (const change of event.diff) {
    const pre = document.createElement("pre");
    pre.textContent =
      change.field +
      "\nBefore  " +
      (change.before ?? "absent") +
      "\nAfter   " +
      (change.after ?? "absent") +
      "\nOffsets " +
      change.changedOffsets.join(", ");
    diff.append(pre);
  }
  if (event.hypothesis) diff.append(document.createElement("br"), event.hypothesis);
}
