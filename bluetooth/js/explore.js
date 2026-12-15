export function matchesKind(kind, entry, observed, connected) {
  const state = entry?.state ?? "default";
  if (kind === "all") return true;
  if (kind === "ignored") return state === "ignored";
  if (state === "ignored") return false;
  switch (kind) {
    case "favourite":
      return state === "favourite";
    case "unidentified":
      return !entry?.confirmed;
    case "saved":
      return !!entry;
    case "seen":
      return observed;
    case "connected":
      return connected;
    default:
      return true;
  }
}
export function chooserOptions(record, services) {
  const name = record?.advertisementFields?.name;
  const optionalServices = [
    ...new Set([...services, ...(record?.uuids ?? []), ...Object.keys(record?.serviceData ?? {})]),
  ];
  return name
    ? { filters: [{ name }], optionalServices }
    : { acceptAllDevices: true, optionalServices };
}
export function connectionPath(device) {
  return device?.gatt?.connected
    ? "connected"
    : typeof device?.gatt?.connect === "function"
      ? "direct"
      : "chooser";
}
export function age(time, now = Date.now()) {
  if (time == null) return "No observation";
  const seconds = Math.max(0, Math.floor((now - time) / 1000));
  return seconds < 60
    ? `${seconds}s ago`
    : seconds < 3600
      ? `${Math.floor(seconds / 60)}m ago`
      : new Date(time).toLocaleString();
}
export async function copyText(text, clipboard, fallback) {
  try {
    await clipboard.writeText(text);
    return "Copied";
  } catch {
    fallback(text);
    return "Clipboard unavailable. Select and copy the text below.";
  }
}
export function transfer(data, share = false) {
  const text = JSON.stringify(data, null, 2);
  const output = document.getElementById("transferText"),
    dialog = document.getElementById("transfer");
  const notice = document.getElementById("transferNotice");
  const feedback = (result) => {
    notice.textContent = result;
    setTimeout(() => {
      if (notice.textContent === result) notice.textContent = "";
    }, 4000);
  };
  const fallback = (value) => {
    output.value = value;
    dialog.showModal();
    output.focus();
    output.select();
  };
  if (share)
    return navigator.share({ text }).then(
      () => feedback("Shared"),
      (e) => {
        feedback(e.message);
        if (e.name !== "AbortError") fallback(text);
      },
    );
  return copyText(text, navigator.clipboard, fallback).then(feedback);
}
export function identityObservation(kind, record, note) {
  return {
    kind,
    note,
    time: Date.now(),
    provenance: "User report",
    lastSeen: record?.lastSeen ?? null,
    rssi: record?.rssi ?? null,
    packets: record?.count ?? 0,
  };
}
