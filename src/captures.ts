import { type Lab, labs } from "./core.ts";
import { legacy, validLegacy } from "./legacy.ts";
import { csv, replay, sessionLabel } from "./sessions.ts";

export type Payload = Record<string, string | number | null>;
export type Report = (text: string, payload: Payload | null) => void;
export type Snapshot = {
  version: 2;
  sessionName: string;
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
    Object.keys(v).length !== 12 ||
    v.version !== 2 ||
    typeof v.sessionName !== "string" ||
    v.sessionName.length > 100 ||
    typeof v.id !== "string" ||
    !uuid.test(v.id) ||
    typeof v.session !== "string" ||
    !uuid.test(v.session)
  )
    return false;
  const lab = labs.find((l) => l.id === v.lab);
  if (
    !lab ||
    typeof v.timestamp !== "string" ||
    !Number.isFinite(Date.parse(v.timestamp)) ||
    new Date(v.timestamp).toISOString() !== v.timestamp
  )
    return false;
  if (![v.name, v.tags, v.notes].every((x) => typeof x === "string" && x.length <= 1000))
    return false;
  const definition =
    v.schema === lab.schema
      ? lab
      : lab.additionalCaptures?.find((capture) => capture.schema === v.schema);
  if (!definition) return validLegacy(v);
  return v.provenance === definition.source && record(v.payload) && definition.validate(v.payload);
}
export function migrate(value: unknown) {
  if (
    record(value) &&
    value.version === 1 &&
    Object.keys(value).length === 11 &&
    !Object.hasOwn(value, "sessionName")
  ) {
    return { ...value, version: 2, sessionName: "" };
  }
  return value;
}
export function snapshot(lab: Lab, session: string, payload: Payload) {
  return {
    version: 2 as const,
    sessionName: "",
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
export async function add(item: unknown) {
  if (!valid(item)) throw Error("Invalid capture");
  await transaction("readwrite", (s) => s.add(item));
}

export function editor(parent: HTMLElement) {
  const form = document.createElement("form");
  form.innerHTML =
    '<label>Save to session<select><option value="">New session for this run</option></select></label><label>Session name<input name="sessionName" maxlength="100"></label><label>Capture name<input name="title" maxlength="1000"></label><label>Tags<input name="tags" maxlength="1000"></label><label>Notes<textarea name="notes" maxlength="1000"></textarea></label><button>Save reading</button> <span role="status"></span>';
  form.hidden = true;
  parent.append(form);
  const status = form.querySelector("span") as HTMLElement;
  const select = form.querySelector("select") as HTMLSelectElement;
  const title = form.elements.namedItem("sessionName") as HTMLInputElement;
  const sessions = new Map<string, Snapshot>();
  function remember(item: Snapshot) {
    if (sessions.has(item.session)) return;
    sessions.set(item.session, item);
    select.add(new Option(sessionLabel(item), item.session));
  }
  transaction("readonly", (s) => s.getAll())
    .then((rows) => rows.map(migrate).filter(valid).forEach(remember))
    .catch(() => {
      status.textContent = "Cannot load sessions.";
    });
  select.onchange = () => {
    const chosen = select.value || current?.session || "";
    title.disabled = sessions.has(chosen);
    title.value = sessions.get(chosen)?.sessionName ?? "";
  };
  let current: Snapshot | undefined;
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (!current) return;
    const fields = new FormData(form);
    const item = {
      ...current,
      session: select.value || current.session,
      sessionName: sessions.get(select.value || current.session)?.sessionName ?? title.value.trim(),
      name: String(fields.get("title")).trim() || current.name,
      tags: String(fields.get("tags")),
      notes: String(fields.get("notes")),
    };
    try {
      await add(item);
      remember(item);
      if (current?.session === item.session && !select.value) {
        select.value = item.session;
        title.disabled = true;
      }
      status.textContent = "Saved on this device";
    } catch {
      status.textContent = "Unable to save. Check storage or duplicate readings.";
    }
  };
  return (reading?: Snapshot) => {
    current = reading;
    form.hidden = !reading;
    if (!reading) {
      status.textContent = "";
      select.value = "";
      title.value = "";
      title.disabled = false;
    }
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
  append("p", sessionLabel(item));
  append("p", item.tags);
  append("p", item.notes);
  const raw = JSON.stringify(item, null, 2);
  const jsonField = labs
    .find((l) => l.id === item.lab)
    ?.additionalCaptures?.find((c) => c.schema === item.schema)?.jsonField;
  const structured = item.payload[jsonField ?? "original"];
  if (typeof structured === "string") {
    const original = document.createElement("details");
    original.innerHTML = "<summary>Inspect original record</summary>";
    const source = document.createElement("pre");
    source.textContent = JSON.stringify(JSON.parse(structured), null, 2);
    original.append(source);
    el.append(original);
  }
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
    '<h1>Captures</h1><p>Saved on this device. Exports may contain precise locations or device names.</p><label>Search captures<input type="search"></label><label>Filter by session<select></select></label><aside></aside><label>Import Fielding, Geo Lab surveys or BLE Lab catalogue<input type="file" accept=".json,.yaml,.yml"></label><p role="status"></p><div></div>';
  const [search, file] = main.querySelectorAll("input");
  const status = main.querySelector('[role="status"]') as HTMLElement;
  const list = main.querySelector("div") as HTMLElement;
  const filter = main.querySelector("select") as HTMLSelectElement;
  const tools = main.querySelector("aside") as HTMLElement;
  async function refresh() {
    try {
      const all: unknown[] = await transaction("readonly", (s) => s.getAll());
      const items = all
        .map(migrate)
        .filter(valid)
        .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
      if (items.length !== all.length) status.textContent = "Unsupported records hidden.";
      const previous = filter.value;
      const sessions = new Map(items.map((x) => [x.session, sessionLabel(x)]));
      filter.replaceChildren(new Option("All sessions", ""));
      for (const [id, label] of sessions) filter.add(new Option(label, id));
      if (sessions.has(previous)) filter.value = previous;
      filter.onchange = () => search.dispatchEvent(new Event("input"));
      search.oninput = () => {
        const matches = items.filter(
          (x) =>
            (!filter.value || x.session === filter.value) &&
            JSON.stringify(x).toLowerCase().includes(search.value.toLowerCase()),
        );
        tools.replaceChildren();
        if (matches.length) {
          const sorted = matches.slice().reverse();
          const button = document.createElement("button");
          button.textContent = `Export CSV (${matches.length})`;
          button.onclick = () => download(csv(sorted), "fielding.csv");
          tools.append(button);
          if (filter.value) tools.append(replay(sorted));
        }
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
      if (source.size > 1048576) throw Error("File too large");
      const parsed: unknown = JSON.parse((await source.text()).replace(/^---\s+/, ""));
      const single = migrate(parsed);
      const { items, scope } = valid(single)
        ? { items: [single], scope: `${single.provenance} · ${single.timestamp}` }
        : await legacy(parsed);
      if (!items.every(valid)) throw Error("Invalid capture");
      if (
        !file.isConnected ||
        !confirm(
          `Import ${items.length} record(s)?\n${scope}\nSource claims are unverified. A duplicate cancels the entire import.`,
        )
      )
        return;
      await transaction("readwrite", (store) => {
        for (const item of items) store.add(item);
        return store.count();
      });
      filter.value = "";
      search.value = "";
      status.textContent = "Imported";
      await refresh();
    } catch {
      status.textContent =
        "Import failed. Check format, size (1 MiB, up to 500 records), duplicates and storage.";
    }
  };
  void refresh();
}
