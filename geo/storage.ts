import { bundle, type Capture, parse } from "./math.ts";

const open = new Promise<IDBDatabase>((resolve, reject) => {
  const request = indexedDB.open("fielding.surveys", 1);
  request.onupgradeneeded = () => request.result.createObjectStore("surveys");
  request.onerror = () => reject(request.error);
  request.onsuccess = () => {
    request.result.onversionchange = () => request.result.close();
    resolve(request.result);
  };
});

// Reject stale writes if another tab has edited this collection.
let previous: string | undefined;
export async function surveys(next?: Capture[]) {
  const db = await open;
  const value = next && JSON.stringify(bundle(next));
  return new Promise<Capture[]>((resolve, reject) => {
    const tx = db.transaction("surveys", next ? "readwrite" : "readonly");
    const store = tx.objectStore("surveys");
    const request = store.get("v1");
    request.onsuccess = () => {
      if (!next) return;
      if (request.result !== previous) {
        tx.abort();
        return;
      }
      if (next.length) store.put(value, "v1");
      else store.delete("v1");
    };
    tx.onabort = () => reject(tx.error);
    tx.oncomplete = () => {
      try {
        previous = next ? (next.length ? value : undefined) : request.result;
        resolve(next ?? (previous ? parse(previous) : []));
      } catch (error) {
        reject(error);
      }
    };
  });
}
