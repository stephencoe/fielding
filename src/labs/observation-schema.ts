type EventRow = {
  capability: string;
  operation: string;
  time: number;
  status: string;
  scope: string;
  decoded: unknown;
};
export function validObservation(payload: Record<string, unknown>) {
  if (
    Object.keys(payload).length !== 3 ||
    typeof payload.name !== "string" ||
    payload.name.length > 512 ||
    typeof payload.evidence !== "string" ||
    payload.evidence.length > 400000
  )
    return false;
  try {
    // Reject excessive nesting before displaying formatted evidence from imported files.
    const depths = new WeakMap<object, number>();
    const rows = JSON.parse(payload.evidence, (_key, value) => {
      if (value && typeof value === "object") {
        let depth = 1;
        for (const child of Object.values(value))
          if (child && typeof child === "object")
            depth = Math.max(depth, 1 + (depths.get(child) ?? 0));
        if (depth > 16) throw Error("Evidence nesting limit");
        depths.set(value, depth);
      }
      return value;
    });
    if (!Array.isArray(rows) || !rows.length || rows.length > 1500) return false;
    if (
      !rows.every(
        (row: EventRow) =>
          row?.scope === "device" &&
          typeof row.capability === "string" &&
          typeof row.operation === "string" &&
          Number.isFinite(row.time) &&
          [
            "observed",
            "verified",
            "declared",
            "not-tested",
            "unknown",
            "denied",
            "unsupported",
            "failed",
          ].includes(row.status),
      )
    )
      return false;
    const rssi =
      rows
        .slice()
        .reverse()
        .find((row: EventRow) => row.capability === "RSSI")?.decoded ?? null;
    return payload.rssiDbm === rssi && (rssi === null || Number.isFinite(rssi));
  } catch {
    return false;
  }
}
