import { changes } from "./dashboard.js";
import { bytes } from "./decoders.js";

export function interpret(raw, little = true) {
  const a = Uint8Array.from(bytes(raw)),
    v = new DataView(a.buffer);
  const result = {
    hex: raw,
    ascii: Array.from(a, (b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : ".")).join(""),
    binary: Array.from(a, (b) => b.toString(2).padStart(8, "0")).join(" "),
  };
  for (const bits of [8, 16, 32])
    if (a.length >= bits / 8) {
      result[`uint${bits}`] = v[`getUint${bits}`](0, little);
      result[`int${bits}`] = v[`getInt${bits}`](0, little);
    }
  return result;
}
export function profile(old = {}, fields = {}, r = {}) {
  const { id, label, room = "", notes = "" } = { ...old, ...fields };
  if (!id || !label?.trim()) throw Error("Choose a device and enter a label first");
  const uuids = [
    ...new Set([...(old.uuids ?? []), ...(r.uuids ?? []), ...Object.keys(r.serviceData ?? {})]),
  ];
  const fingerprints = new Set(old.fingerprints ?? []);
  if (r.manufacturerData || r.serviceData)
    fingerprints.add(
      JSON.stringify([
        r.uuids,
        Object.keys(r.manufacturerData ?? {}),
        Object.keys(r.serviceData ?? {}),
      ]),
    );
  return {
    id,
    label,
    room,
    notes,
    firstSeen: old.firstSeen ?? r.firstSeen ?? Date.now(),
    lastSeen: Math.max(old.lastSeen ?? 0, r.lastSeen ?? 0) || Date.now(),
    uuids,
    fingerprints: [...fingerprints].slice(-32),
    state: fields.state ?? old.state ?? "default",
    confirmed: fields.confirmed ?? old.confirmed ?? false,
    identity: fields.identity ?? old.identity ?? [],
    reports: old.reports ?? [],
    snapshots: old.snapshots ?? [],
  };
}
export async function catalogue() {
  const request = (r) =>
    new Promise((resolve, reject) => {
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  const open = indexedDB.open("fielding.bluetooth", 4);
  open.onupgradeneeded = (e) => {
    if (!e.oldVersion) open.result.createObjectStore("devices", { keyPath: "id" });
    else {
      const scan = open.transaction.objectStore("devices").openCursor();
      scan.onsuccess = () => {
        const c = scan.result;
        if (c) {
          if (c.value.label?.trim()) c.update(profile(c.value));
          else c.delete();
          c.continue();
        }
      };
    }
  };
  const db = await request(open);
  db.onversionchange = () => db.close();
  return (method, arg) =>
    new Promise((resolve, reject) => {
      const tx = db.transaction("devices", method === "getAll" ? "readonly" : "readwrite");
      const store = tx.objectStore("devices");
      // Never resurrect a profile deleted in another tab or overwrite its edits.
      if (method === "update") {
        const read = store.get(arg.id);
        let updated, problem;
        read.onsuccess = () => {
          try {
            if (!read.result)
              throw Error("Profile was deleted. Export this session before leaving.");
            updated = arg.apply(read.result);
            store.put(updated);
          } catch (error) {
            problem = error;
            tx.abort();
          }
        };
        tx.oncomplete = () => resolve(updated);
        tx.onabort = () => reject(problem ?? tx.error);
        return;
      }
      const r =
        method === "observe"
          ? store.get(arg.id)
          : store[method](...(arg === undefined ? [] : [arg]));
      if (method === "observe")
        r.onsuccess = () => {
          if (r.result) store.put(profile(r.result, {}, arg));
        };
      tx.oncomplete = () => resolve(r.result);
      tx.onabort = () => reject(tx.error);
    });
}
const limit = 200;
export class Recorder {
  events = [];
  active = false;
  start(values) {
    this.events = [];
    this.active = true;
    this.add("baseline", values);
  }
  add(kind, values = {}, note = "") {
    if (!this.active) return;
    const event = { kind, time: Date.now(), values: { ...values }, note };
    if (JSON.stringify(event).length > 32000) {
      this.active = false;
      throw Error("Snapshot too large. Recording stopped.");
    }
    this.events.push(event);
    if (this.events.length >= limit) this.active = false;
  }
  export() {
    return { version: 1, events: this.events };
  }
  load(data) {
    if (
      data?.version !== 1 ||
      !Array.isArray(data.events) ||
      data.events.length > limit ||
      data.events[0]?.kind !== "baseline"
    )
      throw Error("Invalid experiment");
    for (const e of data.events) {
      if (
        !["baseline", "snapshot", "marker", "notification", "advertisement", "read"].includes(
          e.kind,
        ) ||
        !Number.isFinite(new Date(e.time).getTime()) ||
        typeof e.note !== "string" ||
        JSON.stringify(e).length > 32000 ||
        !e.values ||
        typeof e.values !== "object" ||
        Array.isArray(e.values) ||
        Object.values(e.values).some(
          (v) => typeof v !== "string" || !/^([\da-f]{2}( [\da-f]{2})*)?$/i.test(v),
        )
      )
        throw Error("Invalid event");
    }
    this.active = false;
    this.events = data.events;
  }
  replay(index) {
    const e = this.events[index],
      previous = this.events[index - 1];
    if (!e) return {};
    const diff = changes(previous?.values, e.values);
    const marker = this.events.slice(0, index).findLast((item) => item.kind === "marker");
    return {
      ...e,
      diff,
      fromBaseline: changes(this.events[0].values, e.values),
      hypothesis:
        marker && diff.length && e.time - marker.time >= 0 && e.time - marker.time <= 5000
          ? `Changes within 5 seconds of ${marker.note} — timing only, causality unknown`
          : undefined,
    };
  }
}
