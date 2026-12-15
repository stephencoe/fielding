export function hex(view) {
  return Array.from(new Uint8Array(view.buffer, view.byteOffset, view.byteLength), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join(" ");
}
export function payload(map) {
  return Object.fromEntries(Array.from(map ?? [], ([key, value]) => [key, hex(value)]));
}
export function observe(previous, event, now = Date.now()) {
  const rssi = Number.isFinite(event.rssi) ? event.rssi : null;
  const count = (previous?.count ?? 0) + 1;
  const samples = (previous?.samples ?? 0) + (rssi === null ? 0 : 1);
  const sum = (previous?.sum ?? 0) + (rssi ?? 0);
  return {
    id: event.device.id,
    name: event.name || event.device.name || previous?.name || "Unknown device",
    count,
    samples,
    sum,
    rssi,
    min: rssi === null ? (previous?.min ?? null) : Math.min(previous?.min ?? rssi, rssi),
    max: rssi === null ? (previous?.max ?? null) : Math.max(previous?.max ?? rssi, rssi),
    average: samples ? sum / samples : null,
    firstSeen: previous?.firstSeen ?? now,
    lastSeen: now,
    txPower: event.txPower ?? null,
    uuids: event.uuids ?? [],
    manufacturerData: payload(event.manufacturerData),
    serviceData: payload(event.serviceData),
  };
}
