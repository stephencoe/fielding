const companies = {
  6: "Microsoft",
  76: "Apple",
  89: "Nordic Semiconductor",
  117: "Samsung",
  224: "Google",
};
export const services = {
  1800: "Generic Access",
  1801: "Generic Attribute",
  1809: "Health Thermometer",
  "180a": "Device Information",
  "180f": "Battery",
  "181a": "Environmental Sensing",
  fe9f: "Google",
  feaa: "Eddystone",
};
export function describe(record) {
  const makers = Object.keys(record.manufacturerData).map((id) => companies[id] ?? `Company ${id}`);
  const names = record.uuids.map((id) => services[id.slice(4, 8).toLowerCase()] ?? id);
  return [...makers, ...names].join(" · ");
}
export function chart(samples) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 240 60");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "Recent signal strength, -110 to -30 dBm");
  const line = document.createElementNS(svg.namespaceURI, "polyline");
  line.setAttribute(
    "points",
    samples
      .map((v, i) =>
        [
          (i * 240) / Math.max(1, samples.length - 1),
          60 - Math.max(0, Math.min(80, v + 110)) * 0.75,
        ].join(","),
      )
      .join(" "),
  );
  line.setAttribute("fill", "none");
  line.setAttribute("stroke", "#5eead4");
  line.setAttribute("stroke-width", "2");
  svg.append(line);
  return svg;
}
export function changes(before = {}, after = {}) {
  const result = [];
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const a = Object.hasOwn(before, key) ? before[key] : null,
      b = Object.hasOwn(after, key) ? after[key] : null;
    if (a === b) continue;
    const left = a ? a.split(" ") : [],
      right = b ? b.split(" ") : [];
    const changedOffsets = [];
    for (let i = 0; i < Math.max(left.length, right.length); i++)
      if (left[i] !== right[i]) changedOffsets.push(i);
    result.push({ field: key, before: a, after: b, changedOffsets });
  }
  return result;
}
