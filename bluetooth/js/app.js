import { mountObservation } from "../../src/labs/observation.ts";
import { changes, chart, describe, services } from "./dashboard.js";
import { bytes, decode } from "./decoders.js";
import { compare, Diagnostics } from "./diagnostics.js";
import { benchmark, decodeValue, instance, properties, standard, summary } from "./evidence.js";
import {
  chooserOptions,
  connectionPath,
  identityObservation,
  matchesKind,
  transfer,
} from "./explore.js";
import {
  add,
  clearSessions,
  evidenceFor,
  focusDevice,
  initMatrix,
  options,
  track,
} from "./matrix.js";
import { hex, observe } from "./model.js";
import { call, capabilities, failure, Link, Scanner } from "./scanner.js";
import { catalogue, interpret, profile, Recorder } from "./session.js";
import { initSuite } from "./suite-ui.js";
import {
  branch,
  catalogueRow,
  describeDevice,
  raw,
  sessionBar,
  timeline,
  workspace,
} from "./ui.js";

try {
  document.documentElement.style.colorScheme = localStorage.getItem("fielding.theme") || "";
} catch {}

const diagnostics = new Diagnostics();
let baseline = null;
const $ = (id) => document.getElementById(id);
const records = new Map(),
  rows = new Map();
let dirty = false;
let diagnosticFeed;
const scanner = new Scanner((event) => {
  diagnosticFeed?.(event);
  const id = event.device.id;
  if (!records.has(id) && records.size >= 500) return;
  const previous = records.get(id);
  const next = observe(previous, event);
  next.advertisementFields = {
    name: event.name ?? null,
    appearance: event.appearance ?? null,
    uuids: event.uuids ?? null,
    txPower: event.txPower ?? null,
  };

  next.signal = [...(previous?.signal ?? []), ...(next.rssi === null ? [] : [next.rssi])].slice(
    -60,
  );
  next.timedSignal = [
    ...(previous?.timedSignal ?? []),
    ...(next.rssi === null ? [] : [{ t: Date.now(), v: next.rssi }]),
  ]
    .filter((p) => Date.now() - p.t <= 60000)
    .slice(-300);
  next.intervals = previous
    ? [...(previous.intervals ?? []), Math.max(0, next.lastSeen - previous.lastSeen)].slice(-60)
    : [];
  const diff = previous
    ? [
        ...changes(previous.manufacturerData, next.manufacturerData).map((c) => ({
          ...c,
          field: `Manufacturer ${c.field}`,
        })),
        ...changes(previous.serviceData, next.serviceData).map((c) => ({
          ...c,
          field: `Service ${c.field}`,
        })),
      ]
    : [];
  next.changeCount = (previous?.changeCount ?? 0) + diff.length;
  // Retain only the latest change, not a historical tracking log.
  next.latestChange = diff.length ? diff : (previous?.latestChange ?? []);
  records.set(id, next);
  dirty = true;
  advertisement(next, event.device);
});
const status = (message) => ($("status").textContent = message);
function render() {
  diagnostics.render(records, !!scanner.scan?.active || !!link?.watching);
  const query = $("filter").value.toLowerCase();
  const threshold = Number($("threshold").value);
  let visible = 0;
  const keys = new Set([...records.keys(), ...saved.keys(), ...devices.keys()]);
  const sorted = [...keys]
    .map((key) => catalogueRow(key, records.get(key), saved.get(key), devices.get(key)))
    .sort((a, b) =>
      $("sort").value === "label"
        ? (saved.get(a.id)?.label || a.name).localeCompare(saved.get(b.id)?.label || b.name)
        : $("sort").value === "stable"
          ? 0
          : $("sort").value === "packets"
            ? b.count - a.count
            : $("sort").value === "recent"
              ? b.lastSeen - a.lastSeen
              : (b.average ?? -127) - (a.average ?? -127),
    );
  $("total").textContent = keys.size;
  $("summary").textContent = id
    ? describeDevice(records.get(id), saved.get(id), devices.get(id))
    : "Choose a device from the catalogue to begin.";
  updateBar();
  for (const [key, row] of rows)
    if (!keys.has(key)) {
      row.remove();
      rows.delete(key);
    }

  $("packets").textContent = sorted.reduce((n, r) => n + r.count, 0);
  $("active").textContent = sorted.filter((r) => r.count && Date.now() - r.lastSeen < 10000).length;
  for (const record of sorted) {
    let row = rows.get(record.id);
    if (!row) {
      row = document.createElement("details");
      row.addEventListener("toggle", () => {
        if (row.open) {
          delete row.dataset.count;
          render();
        }
      });
      const summary = document.createElement("summary");
      summary.append(document.createElement("strong"), document.createElement("small"));
      const key = record.id;
      const actions = document.createElement("div");
      const favourite = button("Favourite", () =>
        setState(key, saved.get(key)?.state === "favourite" ? "default" : "favourite"),
      );
      const ignore = button("Ignore", () =>
        setState(key, saved.get(key)?.state === "ignored" ? "default" : "ignored"),
      );
      const data = () => ({
        id: key,
        profile: saved.get(key),
        observation: records.get(key),
        evidence: evidenceFor(key),
      });
      actions.append(
        favourite,
        ignore,
        button("Copy JSON", () => transfer(data())),
        button("Copy payload", () => {
          const r = records.get(key);
          if (!r) throw Error("No payload observed");
          return transfer({
            manufacturerData: r.manufacturerData,
            serviceData: r.serviceData,
          });
        }),
      );
      if (navigator.share) actions.append(button("Share JSON", () => transfer(data(), true)));
      row.append(
        summary,
        button("Open inspector", () => openDevice(record.id)),
        document.createElement("div"),
      );
      row.append(
        button("Connect", () => direct(key)),
        actions,
      );
      branch(row, "Raw observation & profile").append(document.createElement("pre"));

      rows.set(record.id, row);
      $("devices").append(row);
    }
    const profile = saved.get(record.id),
      device = devices.get(record.id),
      kind = $("kind").value;
    row.hidden =
      !matchesKind(kind, profile, !!record.count, !!device?.gatt?.connected) ||
      (record.rssi !== null && record.rssi < threshold) ||
      !(
        [profile?.label, profile?.room, record.id, record.name].join(" ") +
        " " +
        describe(record) +
        " " +
        record.uuids.join(" ")
      )
        .toLowerCase()
        .includes(query);
    const actions = row.children[4];
    actions.children[0].textContent =
      profile?.state === "favourite" ? "Remove favourite" : "Favourite";
    actions.children[1].textContent = profile?.state === "ignored" ? "Restore" : "Ignore";
    actions.children[3].disabled = !record.count;
    if (!row.hidden) visible++;
    const title = profile?.label || record.name;
    if (row.firstChild.firstChild.textContent !== title)
      row.firstChild.firstChild.textContent = title;
    row.firstChild.lastChild.textContent = describeDevice(record, profile, device);
    if (!row.open || row.hidden) continue;
    const panel = row.children[2];
    if (row.dataset.count === String(record.count)) continue;
    row.dataset.count = String(record.count);
    row.lastChild.ontoggle = () => {
      if (row.lastChild.open)
        row.lastChild.lastChild.textContent = JSON.stringify(
          {
            record: records.get(record.id) ?? null,
            profile: saved.get(record.id) ?? null,
            deviceId: record.id,
          },
          null,
          2,
        );
    };
    row.lastChild.ontoggle();
    if (!record.count) {
      panel.textContent = "No advertisements in this session.";
      continue;
    }
    const caption = document.createElement("p");
    caption.textContent =
      (describe(record) || "Unclassified") +
      " | " +
      record.count +
      " packets | mean observed gap " +
      (record.intervals.length
        ? `${Math.round(record.intervals.reduce((a, b) => a + b, 0) / record.intervals.length)} ms`
        : "—") +
      " | " +
      record.changeCount +
      " payload changes · Vendor/service clues only, product unknown";
    panel.replaceChildren(caption, chart(record.signal));
    if (record.txPower === -128) panel.append("TX power −128 · likely unavailable");
    if (row.open) {
      for (const match of decode(record)) {
        const p = document.createElement("p");
        p.textContent = `${match.label} · ${match.confidence}${match.note ? ` · ${match.note}` : ""}`;
        panel.append(p);
      }
      for (const change of record.latestChange ?? []) {
        const label = document.createElement("p");
        label.textContent = `${change.field} · latest payload change`;
        panel.append(label);
        const grid = document.createElement("div");
        grid.className = "hexgrid";
        const before = bytes(change.before),
          after = bytes(change.after);
        for (let i = 0; i < Math.max(before.length, after.length); i++) {
          const cell = document.createElement("span");
          cell.textContent = after[i] === undefined ? "--" : after[i].toString(16).padStart(2, "0");
          cell.title =
            "Offset " +
            i +
            " · previous " +
            (before[i] ?? "absent") +
            " · current " +
            (after[i] ?? "absent") +
            " (decimal)";
          if (before[i] !== after[i]) cell.className = "changed";
          grid.append(cell);
        }
        panel.append(grid);
      }
    }
  }
  if (![...rows.values()].some((r) => r.open && !r.hidden)) {
    let cursor = $("devices").firstElementChild;
    for (const r of sorted) {
      const el = rows.get(r.id);
      if (el !== cursor) $("devices").insertBefore(el, cursor);
      else cursor = cursor.nextElementSibling;
    }
  }
  $("count").textContent = `${visible} / ${keys.size}`;
  $("empty").hidden = visible > 0;
  $("emptyTitle").textContent = keys.size
    ? "No matching devices"
    : scanner.scan?.active
      ? "Listening for advertisements…"
      : "No devices yet";
  $("hint").textContent = keys.size
    ? "Change the search or filters to see more devices."
    : scanner.scan?.active
      ? "Waiting for the first observation."
      : $("support").textContent;

  dirty = false;
}
$("capabilities").textContent = JSON.stringify(capabilities(), null, 2);
$("availability").onclick = action(
  async () =>
    status(
      (await track(
        "",
        "getAvailability",
        "getAvailability",
        () => call(navigator.bluetooth, "getAvailability"),
        (decoded) => ({ decoded }),
      ))
        ? "Adapter available"
        : "Adapter unavailable",
    ),
  status,
);
$("start").onclick = async () => {
  $("start").disabled = true;
  $("stop").disabled = false;
  updateBar();
  try {
    if (
      !(await track(
        "",
        "requestLEScan",
        "requestLEScan",
        () => scanner.start(),
        (started) => ({ status: started ? "verified" : "unknown" }),
      ))
    )
      return;
    $("stop").disabled = false;
    render();
    status("Scanning — maximum 500 devices per session");
  } catch (error) {
    status(failure(error));
    $("start").disabled = false;
    $("stop").disabled = true;
    updateBar();
  }
};
function stop() {
  diagnostics.silence();
  scanner.stop();
  $("start").disabled = false;
  $("stop").disabled = true;
  status("Scan stopped");
  render();
}
$("stop").onclick = stop;
function release() {
  suite.cancel();
  try {
    stop();
  } finally {
    shutdown();
  }
}
window.addEventListener("pagehide", release);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) release();
});
$("clear").onclick = () => {
  for (const key of records.keys()) if (key !== id && !saved.has(key)) devices.delete(key);
  clearObservation();
  records.clear();
  clearSessions();
  diagnostics.reset();
  rows.clear();
  $("devices").replaceChildren();
  render();
};
$("baseline").onclick = () => {
  baseline = new Map(records);
  $("clear").click();
  $("comparison-result").textContent =
    `Baseline saved: ${baseline.size} devices. Collect a new scan.`;
};
$("compare").onclick = () => {
  $("comparison-result").textContent = baseline
    ? JSON.stringify(compare(baseline, records), null, 2)
    : "Save a baseline first.";
};
$("kind").onchange = render;
$("filter").oninput = render;
$("threshold").oninput = render;
$("sort").onchange = render;
setInterval(() => {
  if (dirty || records.size || saved.size) render();
  else updateBar();
  if (scanner.scan && !scanner.scan.active) {
    if (diagnosticFeed) suite.cancel();
    stop();
  }
}, 750);
$("export").onclick = () => {
  const data = Array.from(records.values(), ({ id, sum, samples, timedSignal, ...rest }) => rest);
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "fielding-scan.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
const devices = new Map(),
  saved = new Map(),
  rec = new Recorder();
let db,
  id = "",
  link,
  values = {},
  generation = 0,
  readers = [],
  displays = [];
const message = (s) => ($("operation").textContent = s);
function action(fn, report = message) {
  return async () => {
    try {
      await fn();
    } catch (e) {
      report(failure(e));
    }
  };
}
function button(text, fn) {
  const b = document.createElement("button");
  b.textContent = text;
  b.onclick = action(fn);
  return b;
}
function download(name, data) {
  const url = URL.createObjectURL(
    new Blob([typeof data === "string" ? data : JSON.stringify(data)], {
      type: typeof data === "string" ? "text/plain" : "application/json",
    }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name + (typeof data === "string" ? ".txt" : ".json");
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function refresh() {
  $("device").replaceChildren(new Option("Select a device", ""));
  for (const key of new Set([...saved.keys(), ...devices.keys()])) {
    if (key !== id && saved.get(key)?.state === "ignored") continue;
    const title =
      saved.get(key)?.label || devices.get(key)?.name || records.get(key)?.name || "Unnamed";
    $("device").add(new Option(`${title} · ${key.slice(-6)}`, key));
  }
  $("device").value = id;
  const { snapshots, ...identity } = saved.get(id) ?? { id };
  $("identityLog").textContent = JSON.stringify(identity.identity ?? [], null, 2);
  $("identity").textContent = JSON.stringify(identity, null, 2);
  options();
  $("archive").replaceChildren();
  for (const entry of snapshots ?? [])
    raw($("archive"), `${entry.label} · ${new Date(entry.time).toLocaleString()}`, entry);
  for (const row of rows.values()) delete row.dataset.count;
  render();
}
const storage = (s) => ($("storage").textContent = s);
for (const key of ["save", "erase", "remove", "catalogExport"]) $(key).disabled = true;
action(async () => {
  db = await track(
    "",
    "Local storage",
    "indexedDB.open",
    catalogue,
    () => ({ decoded: "IndexedDB v4" }),
    { provenance: "IndexedDB" },
  );
  for (const item of await db("getAll")) {
    saved.set(item.id, item);
    suite.restore(item);
  }
  suite.refresh();
  refresh();
  for (const key of ["save", "erase", "remove", "catalogExport"]) $(key).disabled = false;
}, storage)();
async function setState(key, state) {
  if (!db) throw Error("Local storage unavailable");
  const entry = profile(
    saved.get(key),
    {
      id: key,
      state,
      label: saved.get(key)?.label || devices.get(key)?.name || `Unidentified ${key.slice(-6)}`,
    },
    records.get(key),
  );
  await db("put", entry);
  saved.set(key, entry);
  refresh();
  if (key === id && !$("label").value) $("label").value = entry.label;
  message(state === "ignored" ? "Ignored. Use the Ignored filter to restore." : `Saved · ${state}`);
}
async function remember(key, item) {
  const p = saved.get(key);
  if (!p) throw Error("Save a local profile first");
  const entry = { ...p, identity: [...(p.identity ?? []), item].slice(-40) };
  await db("put", entry);
  saved.set(key, entry);
  refresh();
}
$("identityAdd").onclick = action(async () => {
  const item = identityObservation(
    $("identityKind").value,
    records.get(id),
    $("identityNote").value,
  );
  const key = id;
  if (records.has(key)) item.vendorAndServiceClues = describe(records.get(key));
  await remember(key, item);
  add(key, "Identity experiment", "observed", item.kind, {
    decoded: item,
    provenance: item.provenance,
  });
});
const fields = ["label", "room", "notes"];
$("save").onclick = action(async () => {
  const entry = profile(
    saved.get(id),
    {
      id,
      confirmed: $("confirmed").checked,
      ...Object.fromEntries(fields.map((k) => [k, $(k).value])),
    },
    records.get(id),
  );
  await db("put", entry);
  saved.set(entry.id, entry);
  if (id === entry.id) focusDevice(id, devices.get(id));
  refresh();
  storage("Saved locally");
}, storage);
for (const key of ["remove", "erase"])
  $(key).onclick = action(async () => {
    const all = key === "erase",
      target = id;
    if (!confirm(all ? "Clear all saved profiles?" : "Delete selected profile?")) return;
    await db(all ? "clear" : "delete", all ? undefined : target);
    suite.forget(all ? null : target);
    if (all) saved.clear();
    else saved.delete(target);
    select("");
    storage("Deleted");
  }, storage);
$("catalogExport").onclick = () =>
  download("catalogue", { version: 4, devices: [...saved.values()] });
function shutdown() {
  generation++;
  rec.active = false;
  replay();
  const previous = link;
  link = null;
  previous?.close();
  $("gatt").replaceChildren();
  $("gattEmpty").textContent = "Connect to inspect authorised services.";
  readers = [];
  displays = [];
  updateBar();
}
const clearObservation = mountObservation(() =>
  id
    ? {
        name:
          saved.get(id)?.label ||
          devices.get(id)?.name ||
          records.get(id)?.name ||
          "Unnamed device",
        events: evidenceFor(id),
      }
    : null,
);
function select(key) {
  clearObservation();
  shutdown();
  id = key;
  values = {};
  $("confirmed").checked = !!saved.get(id)?.confirmed;
  for (const k of fields) $(k).value = saved.get(id)?.[k] ?? "";
  refresh();
  storage("");
  message("");
  $("capabilities").textContent = JSON.stringify(
    capabilities(navigator.bluetooth, devices.get(id)),
    null,
    2,
  );
  if (records.has(id)) advertisement(records.get(id), devices.get(id));
  updateServices();
  focusDevice(key, devices.get(key));
  suite.reset();
}
function openDevice(key) {
  if (key !== id) select(key);
  location.hash = "inspector";
}
$("device").onchange = () => select($("device").value);
function updateServices() {
  const checked = new Set([...$("standard").querySelectorAll(":checked")].map((el) => el.value));
  const observed = [
    ...(saved.get(id)?.uuids ?? []),
    ...(records.get(id)?.uuids ?? []),
    ...Object.keys(records.get(id)?.serviceData ?? {}),
  ];
  $("standard").replaceChildren();
  for (const uuid of new Set([...Object.keys(services), ...observed])) {
    const label = document.createElement("label"),
      box = document.createElement("input");
    box.type = "checkbox";
    box.value = uuid;
    box.checked = checked.has(uuid);
    label.append(box, ` ${uuid} ${services[uuid] ?? "observed"}`);
    $("standard").append(label);
  }
}
$("inspect").onclick = action(() => choose());
$("grant").onclick = action(() => choose(id));
async function direct(key) {
  if (key !== id) select(key);
  location.hash = "gatt";
  const path = connectionPath(devices.get(key));
  if (path === "connected") return;
  if (path === "chooser") {
    message("Advertisements do not grant GATT access. Select the intended device in the chooser.");
    const chosen = await choose(key);
    if (!chosen || chosen.id !== key) return;
  }
  try {
    await connect(false);
  } catch (e) {
    message(
      failure(e) +
        " · Use Choose again for service access. Advertising alone does not prove connectability.",
    );
  }
}
async function choose(target) {
  const optionalServices = [
    ...[...$("standard").querySelectorAll(":checked")].map((el) => el.value),
    ...$("services")
      .value.split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  ].map((s) => (/^[0-9a-f]{4,8}$/i.test(s) ? parseInt(s, 16) : s));
  const token = generation;
  const d = await track(
    "",
    "requestDevice",
    "requestDevice",
    () =>
      call(
        navigator.bluetooth,
        "requestDevice",
        chooserOptions(records.get(target) ?? saved.get(target), optionalServices),
      ),
    () => ({ decoded: { optionalServices } }),
  );
  if (token !== generation || document.hidden || suite.active()) return;
  if (link && link.device !== d && link.device.id === d.id) shutdown();
  devices.set(d.id, d);
  openDevice(d.id);
  if (target && target !== d.id) message("Different browser ID selected. No profiles were merged.");
  return d;
}
$("reuse").onclick = action(async () => {
  const list = await track(
    "",
    "getDevices",
    "getDevices",
    () => call(navigator.bluetooth, "getDevices"),
    (list) => ({ decoded: list.length }),
  );
  for (const d of list) devices.set(d.id, d);
  refresh();
  message(`${list.length} authorised. Select one or use Choose device.`);
});
function current() {
  const d = devices.get(id);
  if (!d) throw Error("Choose a device first. Saved IDs do not grant access.");
  link ??= new Link(d, () => {
    if (!link) return;
    add(d.id, "Disconnected", "observed", "Link closed", {
      provenance: "Workbench",
    });
    link = null;
    shutdown();
    message("Disconnected");
  });
  return link;
}
$("disconnect").onclick = () => {
  shutdown();
  message("Stopped");
};
$("watch").onclick = action(async () => {
  const l = current();
  if (l.watching) return;
  await track(id, "watchAdvertisements", "watchAdvertisements", () =>
    l.watch((event) => {
      if (!scanner.scan?.active) scanner.listener(event);
    }),
  );
  if (l === link) {
    message("Watching advertisements");
    render();
  }
});
$("unwatch").onclick = () => {
  link?.unwatch();
  message("Watch stopped");
  render();
};
$("events").onchange = () => {
  $("timeline").value = $("events").value;
  replay();
};
function replay() {
  for (const key of ["mark", "snapshot", "finish"]) $(key).disabled = !rec.active;
  $("download").disabled = !rec.events.length;
  const slider = $("timeline");
  slider.max = Math.max(0, rec.events.length - 1);
  $("progress").textContent = `${rec.active ? "Recording" : "Stopped"} · ${rec.events.length}/200`;
  timeline(rec.events, +slider.value, rec.replay(+slider.value));
  updateBar();
  $("event").textContent = rec.events.length
    ? JSON.stringify(rec.replay(+slider.value), null, 2)
    : "";
}
function log(kind, note) {
  if (!rec.active) return;
  try {
    rec.add(kind, values, note);
  } catch (e) {
    message(e.message);
  }
  $("timeline").max = rec.events.length - 1;
  $("timeline").value = rec.events.length - 1;
  replay();
}
function advertisement(r, d) {
  if (d && !devices.has(r.id)) {
    devices.set(r.id, d);
    if (!saved.has(r.id)) $("device").add(new Option(`${r.name} · ${r.id.slice(-6)}`, r.id));
  }
  if (saved.has(r.id) && r.lastSeen > saved.get(r.id).lastSeen) {
    const entry = profile(saved.get(r.id), {}, r);
    saved.set(r.id, entry);
    db("observe", r).catch((e) => storage(failure(e)));
  }
  if (r.id !== id) return;
  const source = "advertisementreceived";
  const ad = { time: r.lastSeen };
  for (const [key, value] of Object.entries({
    RSSI: r.rssi,
    "TX power": r.txPower === -128 ? null : r.txPower,
    "Observed gap (ms)": r.intervals.at(-1) ?? null,
    "Advertised UUIDs": r.advertisementFields.uuids,
    "Advertised name": r.advertisementFields.name,
    Appearance: r.advertisementFields.appearance,
    "Packet count": r.count,
  })) {
    add(id, key, value == null ? "unknown" : "observed", source, {
      ...ad,
      decoded: value,
      ...(key === "TX power" ? { reported: r.advertisementFields.txPower } : {}),
    });
  }
  for (const field of ["manufacturerData", "serviceData"])
    for (const [key, raw] of Object.entries(r[field]))
      add(id, `${field} · ${key}`, "observed", source, {
        ...ad,
        raw,
        decoded: interpret(raw),
        service: field === "serviceData" ? key : null,
      });

  const next = {};
  for (const [k, v] of Object.entries(values)) if (!k.startsWith("ad/")) next[k] = v;
  for (const field of ["manufacturerData", "serviceData"])
    for (const [k, v] of Object.entries(r[field])) next[`ad/${field}/${k}`] = v;
  if (changes(values, next).length) {
    values = next;
    log("advertisement");
  }
}
$("record").onclick = action(() => {
  if (!id) {
    $("progress").textContent = "Select a device first";
    return;
  }
  rec.start(values);
  recordedDevice = id;
  $("timeline").value = 0;
  replay();
});
$("snapshot").onclick = () => log("snapshot");
$("mark").onclick = () => log("marker", $("note").value);
$("finish").onclick = () => {
  rec.active = false;
  replay();
};
$("timeline").oninput = replay;
$("download").onclick = () => download("experiment", rec.export());
$("upload").onchange = action(
  async () => {
    const file = $("upload").files[0];
    if (!file || file.size > 8000000) throw Error("Select JSON under 8 MB");
    rec.load(JSON.parse(await file.text()));
    recordedDevice = null;
    $("timeline").value = 0;
    replay();
  },
  (s) => ($("progress").textContent = s),
);
function showValue(l, obj, path, canRead, notify, context, parent) {
  const key = l.device.id;
  const info = (view) => ({
    raw: hex(view),
    decoded: decodeValue(obj.uuid, hex(view)),
  });
  const readValue = () =>
    track(key, `Read · ${path}`, "readValue", () => l.run(obj, "readValue"), info, context);
  const row = document.createElement("article"),
    output = document.createElement("pre"),
    error = document.createElement("p");
  const value = document.createElement("p");
  const formats = branch(row, "Raw bytes & integer formats");
  formats.append(output);
  row.prepend(path, value, error);
  parent.append(row);
  const display = () => {
    formats.hidden = values[path] === undefined;
    if (!formats.hidden) {
      const decoded = decodeValue(obj.uuid, values[path]);
      value.textContent = decoded.value ?? (values[path] || "Empty value");
    }
    if (values[path] !== undefined)
      output.textContent = JSON.stringify(
        interpret(values[path], !$("order").selectedIndex),
        null,
        2,
      );
  };
  displays.push(display);
  display();
  function receive(view, kind) {
    if (link !== l) return;
    values[path] = hex(view);
    const decoded = info(view).decoded;
    if (saved.has(key) && ["Device name", "Model", "Manufacturer"].includes(decoded.name))
      remember(key, {
        kind: decoded.name,
        provenance: `GATT ${kind}`,
        time: Date.now(),
        path,
        raw: values[path],
        value: decoded.value,
      }).catch((e) => storage(e.message));
    if (kind === "notification")
      add(key, `Notification · ${path}`, "observed", "characteristicvaluechanged", {
        ...context,
        ...info(view),
      });
    display();
    log(kind, path);
  }
  let reading = false;
  const report = (s) => (error.textContent = s);
  if (canRead) {
    const read = async () => {
      if (reading || bench) return;
      reading = true;
      try {
        receive(await readValue(), "read");
        report("");
      } catch (e) {
        report(failure(e));
      } finally {
        reading = false;
      }
    };
    readers.push(read);
    row.append(
      button("Read", read),
      button("Benchmark 3 reads", async () => {
        if (bench || l.busy) throw Error("Operation in progress");
        if (l.subs.has(obj)) throw Error("Unsubscribe before timing reads on this characteristic.");
        bench = l;
        $("timings").textContent = "Timing reads…";
        const result = await benchmark(
          async () => receive(await readValue(), "read"),
          l.abort.signal,
        );
        bench = null;
        timings(key, `Reads · ${path}`, result);
        if (result.stopped) l.close();
      }),
    );
  }
  if (notify) {
    const toggle = button("Subscribe", async () => {
      try {
        if (bench) throw Error("Wait for the benchmark to finish.");
        const operation = l.subs.has(obj) ? "stopNotifications" : "startNotifications";
        await track(
          key,
          `${operation} · ${path}`,
          operation,
          () =>
            l.toggle(obj, (e) => {
              if (!reading) receive(e.target.value, "notification");
            }),
          undefined,
          context,
        );
        toggle.textContent = l.subs.has(obj) ? "Unsubscribe" : "Subscribe";
        report("");
      } catch (e) {
        report(failure(e));
      }
    });
    row.append(toggle);
  }
}
$("order").onchange = () =>
  displays.forEach((fn) => {
    fn();
  });
$("readAll").onclick = action(async () => {
  const l = current();
  for (const read of readers.slice(0, 64)) {
    if (l !== link) return;
    await read();
  }
});
let bench, recordedDevice;
function timings(key, cap, result) {
  $("timings").textContent = JSON.stringify(result, null, 2);
  add(
    key,
    `Benchmark · ${cap}`,
    result.errors ? "failed" : result.stopped ? "unknown" : "verified",
    "Benchmark",
    { decoded: result, provenance: "Performance clock" },
  );
}
$("cancelBench").onclick = () => bench?.close();
$("timeConnect").onclick = action(() => connect(true));
$("connect").onclick = action(() => connect(false));
async function connect(timed) {
  const l = current();
  if (l.busy || l.device.gatt?.connected) throw Error("Disconnect before reconnecting");
  message("Connecting…");
  updateBar();
  const key = l.device.id;
  if (bench) throw Error("Benchmark already running");
  if (timed) bench = l;
  const start = performance.now();
  let server;
  try {
    server = await track(key, "connect", "connect", () => l.run(l.device.gatt, "connect"));
    if (timed) timings(key, "Connection", summary([Math.round(performance.now() - start)]));
  } catch (e) {
    if (timed) {
      timings(key, "Connection", {
        ...summary([], e.name === "AbortError" ? 0 : 1),
        stopped: e.message,
      });
      l.close();
    }
    throw e;
  } finally {
    if (timed) bench = null;
  }

  const panel = $("gatt");
  updateBar();
  async function list(target, key, path) {
    try {
      const context = {
        service: target.service?.uuid ?? target.uuid ?? null,
        characteristic: target.service ? target.uuid : null,
      };
      return await track(
        l.device.id,
        key + (path === "GATT" ? "" : ` · ${path}`),
        key,
        () => l.run(target, key),
        (items) => ({ decoded: items.map((item) => item.uuid).sort() }),
        context,
      );
    } catch (e) {
      if (link !== l) throw e;
      panel.append(document.createElement("p"), `${path} ${key} ${failure(e)}`);
      return [];
    }
  }
  const groups = await list(server, "getPrimaryServices", "GATT");
  $("gattEmpty").textContent = groups.length
    ? "Loading services…"
    : "No authorised services returned. Check chooser permissions.";
  for (const [i, s] of groups.entries()) {
    const service = instance(groups, i);
    const short = s.uuid.match(/^0000([0-9a-f]{4})-0000-1000-8000-00805f9b34fb$/i)?.[1];
    const group = branch(panel, `${services[short] || "Service"} · ${service}`);
    add(key, `Service · ${service}`, "observed", "getPrimaryServices", {
      service: s.uuid,
      decoded: s.uuid,
    });
    const characteristics = await list(s, "getCharacteristics", service);
    for (const [j, c] of characteristics.entries()) {
      const path = `${service}/${instance(characteristics, j)}`;
      const declared = properties(c.properties);
      const context = { service: s.uuid, characteristic: c.uuid };
      const props = Object.keys(declared).filter((k) => declared[k]);
      add(
        key,
        `${standard(c.uuid) ?? "Characteristic"} · ${path}`,
        "declared",
        "getCharacteristics",
        { ...context, decoded: declared },
      );
      if (declared.read) add(key, `Read · ${path}`, "not-tested", "Discovered", context);
      if (declared.notify || declared.indicate)
        add(key, `startNotifications · ${path}`, "not-tested", "Discovered", context);
      const characteristic = branch(
        group,
        `${standard(c.uuid) ?? c.uuid} · ${props.join(" · ") || "Properties unknown"}`,
      );
      raw(characteristic, "All property flags", declared);
      showValue(
        l,
        c,
        path,
        c.properties?.read,
        c.properties?.notify || c.properties?.indicate,
        context,
        characteristic,
      );
      const descriptors = await list(c, "getDescriptors", path);
      for (const [k, d] of descriptors.entries()) {
        const descriptorPath = `${path}/${instance(descriptors, k)}`,
          details = { ...context, descriptor: d.uuid };
        add(key, `Descriptor · ${descriptorPath}`, "observed", "getDescriptors", {
          ...details,
          decoded: d.uuid,
        });
        showValue(
          l,
          d,
          descriptorPath,
          true,
          false,
          details,
          branch(characteristic, `Descriptor · ${d.uuid}`),
        );
      }
    }
  }
  render();
  if (link === l)
    message(`${groups.length} authorised services. To request more, use the chooser.`);
}
initMatrix(
  saved,
  async (entry) => {
    await db("put", entry);
    saved.set(entry.id, entry);
    refresh();
  },
  download,
  (key) => (key && key === recordedDevice ? structuredClone(rec.export()) : null),
);
function updateBar() {
  sessionBar({
    scan: !!scanner.scan?.active,
    waiting: $("start").disabled,
    connected: !!devices.get(id)?.gatt?.connected,
    watch: !!link?.watching,
    recording: rec.active,
    count: rec.events.length,
    hasLink: !!link,
  });
}
const suite = initSuite({
  selection: () => ({ id, device: devices.get(id), profile: saved.get(id) }),
  occupied: () => !!(link || bench || rec.active || ($("start").disabled && !scanner.scan?.active)),
  feed(listener) {
    if (!scanner.scan?.active) return null;
    diagnosticFeed = listener;
    return () => {
      diagnosticFeed = null;
    };
  },
  async save(key, apply) {
    const entry = await db("update", { id: key, apply });
    saved.set(entry.id, entry);
    refresh();
  },
  download,
});
window.addEventListener("hashchange", () => {
  if (location.hash !== "#diagnostics") suite.cancel();
});
const support = capabilities();
$("support").textContent = support.requestLEScan
  ? "Start a scan or choose a device to inspect."
  : support.requestDevice
    ? "Scanning is unavailable here. Use Choose device instead."
    : "This browser lacks Bluetooth discovery. Saved profiles and experiment imports are still available.";
window.addEventListener("hashchange", workspace);
select("");
workspace();
render();
