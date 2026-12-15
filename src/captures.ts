import { type Lab, labs } from "./core.ts";

export type Payload = Record<string, string | number | null>;
export type Report = (text: string, payload: Payload | null) => void;
type Snapshot = {
  version: 1;
  id: string;
  session: string;
  lab: string;
  schema: string;
  timestamp: string;
  provenance: string;
  payload: Payload;
  name: string;
  notes: string;
  tags: string;
};
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
function record(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}
export function valid(v: unknown): v is Snapshot {
  if (
    !record(v) ||
    Object.keys(v).length !== 11 ||
    v.version !== 1 ||
    typeof v.id !== "string" ||
    !uuid.test(v.id) ||
    typeof v.session !== "string" ||
    !uuid.test(v.session)
  )
    return false;
  const lab = labs.find((l) => l.id === v.lab);
  if (
    !lab ||
    v.schema !== lab.schema ||
    v.provenance !== lab.source ||
    typeof v.timestamp !== "string" ||
    !Number.isFinite(Date.parse(v.timestamp)) ||
    new Date(v.timestamp).toISOString() !== v.timestamp
  )
    return false;
  if (![v.name, v.tags, v.notes].every((x) => typeof x === "string" && x.length <= 1000))
    return false;
  return record(v.payload) && lab.validate(v.payload);
}
export function snapshot(lab: Lab, session: string, payload: Payload) {
  return {
    version: 1 as const,
    id: crypto.randomUUID(),
    session,
    lab: lab.id,
    schema: lab.schema,
    timestamp: new Date().toISOString(),
    provenance: lab.source,
    payload,
    name: lab.title,
    notes: "",
    tags: "",
  };
}

function transaction<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
) {
  return new Promise<T>((resolve, reject) => {
    const open = indexedDB.open("fielding.observations", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("captures", { keyPath: "id" });
    open.onerror = () => reject(open.error);
    let blocked = false;
    open.onblocked = () => {
      blocked = true;
      reject(Error("Storage blocked"));
    };
    open.onsuccess = () => {
      const db = open.result;
      if (blocked) return db.close();
      try {
        const tx = db.transaction("captures", mode);
        const request = action(tx.objectStore("captures"));
        tx.oncomplete = () => resolve(request.result);
        tx.onabort = () => reject(tx.error);
      } catch (e) {
        reject(e);
      } finally {
        db.close();
      }
    };
  });
}
async function add(item: unknown) {
  if (!valid(item)) throw Error("Invalid capture");
  await transaction("readwrite", (s) => s.add(item));
}

export function editor(parent: HTMLElement) {
  const form = document.createElement("form");
  form.innerHTML =
    '<label>Capture name<input name="title" maxlength="1000"></label><label>Tags<input name="tags" maxlength="1000"></label><label>Notes<textarea name="notes" maxlength="1000"></textarea></label><button>Save reading</button> <span role="status"></span>';
  form.hidden = true;
  parent.append(form);
  const status = form.querySelector("span") as HTMLElement;
  let current: Snapshot | undefined;
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (!current) return;
    const fields = new FormData(form);
    const item = {
      ...current,
      name: String(fields.get("title")).trim() || current.name,
      tags: String(fields.get("tags")),
      notes: String(fields.get("notes")),
    };
    try {
      await add(item);
      status.textContent = "Saved on this device";
    } catch {
      status.textContent = "Unable to save. Check storage or duplicate readings.";
    }
  };
  return (reading?: Snapshot) => {
    current = reading;
    form.hidden = !reading;
    if (!reading) status.textContent = "";
  };
}

function download(data: string, file: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data], { type: "application/octet-stream" }));
  a.download = file;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

function card(item: Snapshot, refresh: () => void) {
  const el = document.createElement("section");
  function append(tag: string, text: string) {
    const child = document.createElement(tag);
    child.textContent = text;
    el.append(child);
    return child;
  }
  append("small", `${item.lab} · ${new Date(item.timestamp).toLocaleString()}`);
  append("h2", item.name);
  append("p", item.tags);
  append("p", item.notes);
  const raw = JSON.stringify(item, null, 2);
  const details = document.createElement("details");
  details.innerHTML = "<summary>Inspect JSON</summary>";
  const pre = document.createElement("pre");
  pre.textContent = raw;
  details.append(pre);
  el.append(details);
  const copy = append("button", "Copy");
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(raw);
      copy.textContent = "Copied";
    } catch {
      details.open = true;
      window.getSelection()?.selectAllChildren(pre);
      copy.textContent = "Copy selected text";
    }
  };
  for (const extension of ["json", "yaml"]) {
    append("button", extension.toUpperCase()).onclick = () =>
      download(raw, `${item.id}.${extension}`);
  }
  append("button", "Delete").onclick = async () => {
    if (!confirm("Delete this capture from this device?")) return;
    try {
      await transaction("readwrite", (s) => s.delete(item.id));
      refresh();
    } catch {
      append("p", "Deletion failed");
    }
  };
  return el;
}

export function library(main: HTMLElement) {
  main.innerHTML =
    '<h1>Captures</h1><p>Saved on this device. Exports may contain precise locations or device names.</p><label>Search captures<input type="search"></label><label>Import Fielding JSON<input type="file" accept=".json,.yaml"></label><p role="status"></p><div></div>';
  const [search, file] = main.querySelectorAll("input");
  const status = main.querySelector('[role="status"]') as HTMLElement;
  const list = main.querySelector("div") as HTMLElement;
  async function refresh() {
    try {
      const all: unknown[] = await transaction("readonly", (s) => s.getAll());
      const items = all.filter(valid).sort((a, b) => b.timestamp.localeCompare(a.timestamp));
      if (items.length !== all.length) status.textContent = "Unsupported records hidden.";
      search.oninput = () => {
        const matches = items.filter((x) =>
          JSON.stringify(x).toLowerCase().includes(search.value.toLowerCase()),
        );
        list.replaceChildren(...matches.map((item) => card(item, refresh)));
        if (!matches.length)
          list.textContent = items.length ? "No matches" : "No saved observations";
      };
      search.dispatchEvent(new Event("input"));
    } catch {
      status.textContent = "Cannot read local storage.";
    }
  }
  file.onchange = async () => {
    const source = file.files?.[0];
    if (!source) return;
    file.value = "";
    try {
      if (source.size > 65536) throw Error("File too large");
      const item: unknown = JSON.parse(await source.text());
      if (!valid(item)) throw Error("Unsupported");
      if (
        !confirm(
          `Import one ${item.lab} capture dated ${item.timestamp}? Source claims are unverified.`,
        )
      )
        return;
      await add(item);
      search.value = "";
      status.textContent = "Imported";
      await refresh();
    } catch {
      status.textContent = "Import failed. Check format, size (64 KiB), duplicates and storage.";
    }
  };
  void refresh();
}
