// Decoders describe protocol families, never establish device identity.
export const decoders = [
  {
    id: "terma",
    match: (r) => /^Terma Wireless$/i.test(r.name),
    decode: () => ({
      label: "Terma Blue Line candidate",
      confidence: "advertised name",
      note: "Use Terma Lab for authorised control.",
    }),
  },
  {
    id: "eddystone",
    match: (r) => r.uuids.includes("0000feaa-0000-1000-8000-00805f9b34fb"),
    decode: () => ({ label: "Eddystone service", confidence: "service UUID" }),
  },
  {
    id: "environment",
    match: (r) => r.uuids.includes("0000181a-0000-1000-8000-00805f9b34fb"),
    decode: () => ({
      label: "Environmental sensing",
      confidence: "service UUID",
    }),
  },
];
export function decode(record) {
  return decoders.filter((p) => p.match(record)).map((p) => p.decode(record));
}
export function bytes(value = "") {
  return value?.trim()
    ? value
        .trim()
        .split(/\s+/)
        .map((v) => parseInt(v, 16))
    : [];
}
