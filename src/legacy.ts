import type { Payload, Snapshot } from "./captures.ts";

type Row = Record<string, unknown>;
function object(value: unknown): value is Row {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function text(value: unknown): value is string {
  return typeof value === "string" && value.length <= 1000;
}
function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}
function checkTree(data: unknown, depth = 0): void {
  if (depth > 16 || (typeof data === "number" && !finite(data))) throw Error("Invalid data");
  if (data && typeof data === "object")
    for (const child of Object.values(data)) checkTree(child, depth + 1);
}
function describe(schema: string, row: Row) {
  const original = JSON.stringify(row);
  if (schema === "geo-lab/v1") {
    const {
      name,
      notes,
      position: p,
      timestamp,
      bearing,
      count,
      dispersion,
      source,
      reference,
      confidence,
    } = row;
    if (
      !text(name) ||
      !text(notes) ||
      !finite(timestamp) ||
      !finite(bearing) ||
      bearing < 0 ||
      bearing >= 360 ||
      !finite(count) ||
      !Number.isSafeInteger(count) ||
      count < 1 ||
      !(dispersion === null || (finite(dispersion) && dispersion >= 0)) ||
      !text(source) ||
      !text(reference) ||
      !text(confidence)
    )
      throw Error("Invalid survey");
    const payload: Payload = { bearingDegrees: bearing, reference, original };
    if (p !== null) {
      if (
        !object(p) ||
        !finite(p.latitude) ||
        Math.abs(p.latitude) > 90 ||
        !finite(p.longitude) ||
        Math.abs(p.longitude) > 180 ||
        !finite(p.accuracy) ||
        p.accuracy < 0 ||
        !finite(p.timestamp)
      )
        throw Error("Invalid fix");
      Object.assign(payload, {
        latitude: p.latitude,
        longitude: p.longitude,
        accuracyM: p.accuracy,
      });
    }
    return {
      lab: "geo",
      name,
      notes,
      payload,
      time: timestamp,
      provenance: "Geo Lab survey",
      tags: "survey",
    };
  }
  const { label, notes, id, room, state, lastSeen } = row;
  if (
    schema !== "ble-lab/catalogue-v4" ||
    !text(label) ||
    !label.trim() ||
    !text(notes) ||
    !text(room) ||
    !text(id) ||
    !id ||
    !text(state) ||
    !["default", "ignored", "favourite"].includes(state) ||
    !finite(lastSeen)
  )
    throw Error("Invalid profile");
  return {
    lab: "bluetooth",
    name: label,
    notes,
    payload: { room, state, original } as Payload,
    time: lastSeen,
    provenance: "BLE Lab catalogue",
    tags: state,
  };
}

export function validLegacy(value: Row) {
  try {
    const p = value.payload;
    if (
      !object(p) ||
      typeof p.original !== "string" ||
      p.original.length > 1048576 ||
      typeof value.schema !== "string"
    )
      return false;
    const row: unknown = JSON.parse(p.original);
    if (!object(row)) return false;
    checkTree(row);
    const expected = describe(value.schema, row);
    return (
      value.lab === expected.lab &&
      value.provenance === expected.provenance &&
      value.timestamp === new Date(expected.time).toISOString() &&
      Object.keys(p).length === Object.keys(expected.payload).length &&
      Object.entries(expected.payload).every(([k, v]) => p[k] === v)
    );
  } catch {
    return false;
  }
}

async function digestId(input: string) {
  const bytes = new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input)),
  );
  const hex = Array.from(bytes.slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join("-");
}

export async function legacy(data: unknown) {
  if (!object(data)) throw Error("Unknown file");
  const geo = data.schema === "geo-lab/v1";
  const schema = geo ? "geo-lab/v1" : "ble-lab/catalogue-v4";
  const rows = geo ? data.surveys : data.version === 4 ? data.devices : null;
  if (!Array.isArray(rows) || !rows.length || rows.length > 500) throw Error("Unsupported records");
  const session = crypto.randomUUID();
  const items: Snapshot[] = [];
  for (const row of rows) {
    if (!object(row)) throw Error("Invalid record");
    checkTree(row);
    const { time, ...metadata } = describe(schema, row);
    const item: Snapshot = {
      ...metadata,
      schema,
      timestamp: new Date(time).toISOString(),
      version: 2,
      session,
      sessionName: metadata.provenance,
      id: await digestId(schema + metadata.payload.original),
    };
    if (new Blob([JSON.stringify(item, null, 2)]).size > 1048576) throw Error("Record too large");
    items.push(item);
  }
  const scope = geo
    ? "Geo Lab surveys only. Sensor samples stay in the original file."
    : "BLE Lab profiles including identifiers and notes. No devices will be authorised or contacted.";
  return { items, scope };
}
