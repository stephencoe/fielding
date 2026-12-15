import { interpret } from "./session.js";
export const flags = [
  "broadcast",
  "read",
  "write",
  "writeWithoutResponse",
  "notify",
  "indicate",
  "authenticatedSignedWrites",
  "reliableWrite",
  "writableAuxiliaries",
];
export const statuses = [
  "declared",
  "observed",
  "verified",
  "denied",
  "failed",
  "unsupported",
  "unknown",
  "not-tested",
];
export function properties(obj) {
  return Object.fromEntries(flags.map((k) => [k, obj?.[k] ?? null]));
}
export function classify(error) {
  switch (error.name) {
    case "SecurityError":
    case "NotAllowedError":
      return "denied";
    case "Absent":
    case "NotSupportedError":
      return "unsupported";
    case "NotFoundError":
    case "AbortError":
      return "unknown";
    default:
      return "failed";
  }
}
export function evidence(device, capability, status, operation, extra = {}) {
  const { error, ...data } = extra;
  return {
    capability,
    scope: device ? "device" : "browser",
    device: device || null,
    status: error ? classify(error) : status,
    operation,
    time: Date.now(),
    provenance: "Web Bluetooth",
    service: null,
    characteristic: null,
    descriptor: null,
    raw: null,
    decoded: null,
    latencyMs: null,
    ...data,
    error: error ? { name: error.name, message: error.message } : null,
  };
}
export function aggregate(events) {
  const rows = new Map();
  for (const e of events) {
    const history = rows.get(e.capability) ?? [];
    history.push(e);
    rows.set(e.capability, history);
  }
  return rows;
}
export function compareRows(left, right) {
  const a = aggregate(left),
    b = aggregate(right);
  const signature = (e) => JSON.stringify([e.status, e.raw, e.decoded, e.error]);
  return [...new Set([...a.keys(), ...b.keys()])].map((key) => {
    const current = a.get(key) ?? [],
      other = b.get(key) ?? [];
    return {
      key,
      current,
      other,
      change:
        !current.length || !other.length
          ? "unknown"
          : signature(current.at(-1)) === signature(other.at(-1))
            ? "same"
            : "changed",
    };
  });
}
const names = {
  "2a00": "Device name",
  "2a19": "Battery level",
  "2a29": "Manufacturer",
  "2a24": "Model",
  "2a25": "Serial number",
  "2a26": "Firmware",
  "2a27": "Hardware",
  "2a28": "Software",
  "2a6e": "Temperature",
  "2a6f": "Humidity",
  "2a6d": "Pressure",
};
export function standard(uuid) {
  const id = uuid?.toLowerCase().replace(/^0000([a-f0-9]{4})-0000-1000-8000-00805f9b34fb$/, "$1");
  return Object.hasOwn(names, id) ? names[id] : null;
}
export function decodeValue(uuid, raw) {
  const name = standard(uuid),
    v = interpret(raw);
  const bytes = Uint8Array.from(raw ? raw.split(" ") : [], (s) => parseInt(s, 16));
  let value = null;
  if (name === "Battery level" && bytes.length === 1 && v.uint8 <= 100) value = `${v.uint8} %`;
  else if (name === "Temperature" && bytes.length === 2 && v.int16 !== -32768)
    value = `${v.int16 / 100} °C`;
  else if (name === "Humidity" && bytes.length === 2 && v.uint16 <= 10000)
    value = `${v.uint16 / 100} %`;
  else if (name === "Pressure" && bytes.length === 4 && v.uint32 !== 4294967295)
    value = `${v.uint32 / 10} Pa`;
  else if (
    [
      "Device name",
      "Manufacturer",
      "Model",
      "Serial number",
      "Firmware",
      "Hardware",
      "Software",
    ].includes(name)
  )
    value = new TextDecoder().decode(bytes);
  return { name, value, ...v };
}
export function summary(times, errors = 0) {
  const a = [...times].sort((x, y) => x - y),
    mid = Math.floor(a.length / 2);
  return {
    samples: a.length,
    medianMs: a.length ? (a[mid] + a[Math.floor((a.length - 1) / 2)]) / 2 : null,
    minMs: a[0] ?? null,
    maxMs: a.at(-1) ?? null,
    errors,
  };
}
export async function benchmark(task, signal, delay = 750) {
  const times = [];
  try {
    for (let i = 0; i < 3; i++) {
      signal.throwIfAborted();
      if (i)
        await new Promise((resolve, reject) => {
          const cancel = () => {
            clearTimeout(timer);
            reject(signal.reason);
          };
          const timer = setTimeout(() => {
            signal.removeEventListener("abort", cancel);
            resolve();
          }, delay);
          signal.addEventListener("abort", cancel, { once: true });
        });
      signal.throwIfAborted();
      const start = performance.now();
      await task();
      times.push(Math.round(performance.now() - start));
    }
    return summary(times);
  } catch (e) {
    return {
      ...summary(times, e.name === "AbortError" ? 0 : 1),
      stopped: e.message,
    };
  }
}
// A browser may reorder unrelated services on reconnect.
export function instance(items, index) {
  const uuid = items[index].uuid;
  const count = items.slice(0, index).filter((item) => item.uuid === uuid).length;
  return count ? `${uuid} #${count + 1}` : uuid;
}
export function audit(events) {
  const writable = new Set(),
    exposed = new Set(),
    denials = new Set();
  for (const e of events) {
    if (
      e.status === "declared" &&
      [
        "write",
        "writeWithoutResponse",
        "authenticatedSignedWrites",
        "reliableWrite",
        "writableAuxiliaries",
      ].some((k) => e.decoded?.[k])
    )
      writable.add(e.capability);
    if (e.raw !== null) exposed.add(e.capability);
    if (e.status === "denied") denials.add(e.capability);
  }
  return {
    writable: [...writable],
    exposed: [...exposed],
    denials: [...denials],
    pairingPrompt: events.some((e) => e.capability === "Pairing prompt" && e.status === "observed")
      ? "Reported"
      : "Unknown",
  };
}
