import { add } from "../src/captures.ts";
import { legacy } from "../src/legacy.ts";
import { environment } from "./environment.ts";
import { aggregate, bundle, type Capture, parse, units, wrap } from "./math.ts";
import { locate, orient, recent, state as s, sensors, stop, stopGPS } from "./sensors.ts";
import { surveys } from "./storage.ts";
import { el, escapeText, fmt, input, metrics, notice } from "./ui.ts";
import { dial, dirs, icon, topo } from "./visual.ts";

let saved: Capture[] = [];
const root = document.documentElement;
try {
  root.classList.toggle(
    "light",
    (localStorage.getItem("fielding.theme") ||
      getComputedStyle(document.documentElement).getPropertyValue("--preferred").trim()) ===
      "light",
  );
} catch {}
const renderEnvironment = environment(() => saved);
const pages = ["Overview", "Compass", "Survey", "Environment", "Inspector"];
const nav = document.querySelector("nav") as HTMLElement;
nav.innerHTML = pages
  .map((name) => `<a href="#${name.toLowerCase()}">${icon(name.toLowerCase())}${name}</a>`)
  .join("");
for (const i of document.querySelectorAll<HTMLElement>("[data-icon]"))
  i.outerHTML = icon(i.dataset.icon ?? "");
el("theme").innerHTML = icon("theme");
el("theme").onclick = () => {
  const light = root.classList.toggle("light");
  try {
    localStorage.setItem("fielding.theme", light ? "light" : "dark");
  } catch {}
};
topo(el("topo") as HTMLCanvasElement);
function route() {
  const page =
    pages.map((x) => x.toLowerCase()).find((x) => location.hash === `#${x}`) ?? "overview";
  for (const a of nav.querySelectorAll("a")) {
    const match = a.hash === `#${page}`;
    a.classList.toggle("active", match);
    el(a.hash.slice(1)).hidden = !match;
  }
  el("data").hidden = !["survey", "inspector"].includes(page);
  if (page === "environment") renderEnvironment();
  window.scrollTo(0, 0);
  render();
}
function toggle() {
  if (s.watch !== null || s.active) stop();
  else {
    locate();
    orient();
  }
  render();
}
el("enable").onclick = toggle;
for (const b of document.querySelectorAll<HTMLButtonElement>(".start")) b.onclick = toggle;
el("help").onclick = () => {
  el("permissions").hidden = !el("permissions").hidden;
};
el("locate").onclick = () => (s.watch === null ? locate() : stopGPS());
el("orient").onclick = () => (s.active ? stop() : orient());
el("sample").onclick = () => {
  if (s.end) stopGPS();
  else {
    el("fixes").setAttribute("open", "");
    locate(Number(input("duration").value));
  }
  render();
};
const deg = (n: unknown) => fmt(n, "°");
const date = (n: number) => new Date(n).toLocaleString();
const coords = (p: { latitude: number; longitude: number }) =>
  `${fmt(p.latitude, "", 6)}, ${fmt(p.longitude, "", 6)}`;
const rendered = new WeakMap<HTMLElement, string>();
const set = (id: string, html: string) => {
  const node = el(id);
  if (rendered.get(node) !== html) {
    node.innerHTML = html;
    rendered.set(node, html);
  }
};
function render() {
  const now = Date.now();
  if (s.end && now >= s.end) stopGPS();
  const active = s.watch !== null || s.active;
  el("activity").textContent = active ? "● Active" : "Idle";
  const label = active ? "Stop sensors" : "Enable sensors";
  for (const b of document.querySelectorAll(".start"))
    if (b.textContent !== label) b.textContent = label;
  const { mean, dispersion, warning } = recent();
  const direction = s.angle === null ? "—" : dirs[Math.round(s.angle / 45) % 8];
  const orientation = { Heading: deg(s.angle), Direction: direction, Reference: s.reference };
  if (!el("overview").hidden) {
    set("enable", icon("target") + label);
    set("locate", s.watch === null ? "Start location" : "Stop location");
    set("orient", s.active ? "Stop sensors" : "Start motion &amp; orientation");
    set("status", active ? "Sensors enabled" : "Sensors idle");
    set(
      "sample",
      s.end ? `Stop · ${Math.ceil((s.end - now) / 1000)} s` : `${icon("play")}Start sampling`,
    );
    const f = s.latest;
    set(
      "gps",
      sensors.Geolocation.state === "Receiving" && now - sensors.Geolocation.last > 30000
        ? "Stale"
        : sensors.Geolocation.state,
    );
    set(
      "coords",
      metrics({
        Latitude: fmt(f?.latitude, "°", 6),
        Longitude: fmt(f?.longitude, "°", 6),
        "Horizontal accuracy": fmt(f?.accuracy, " m"),
        Altitude: fmt(f?.altitude, " m"),
      }),
    );
    if (el("fixes").hasAttribute("open")) {
      const a = aggregate(s.fixes);
      set(
        "stats",
        a && f
          ? `<p>${date(f.timestamp)} · ${fmt((now - f.timestamp) / 1000, " s ago")} · ${s.fixes.length} samples</p>
 Altitude accuracy ${fmt(f.altitudeAccuracy, " m")} · Speed ${fmt(f.speed, " m/s")} · Movement heading ${deg(f.heading)}
 <p>Best fix ${coords(a.best)} ± ${fmt(a.best.accuracy, " m")}<br>Weighted estimate ${coords(a)}<br>RMS spread ${s.fixes.length > 1 ? fmt(a.spread, " m") : "—"}</p>`
          : "Waiting for a position.",
      );
    }
    set("mini", dial(s.angle));
    set("summary", metrics(orientation));
    const all = Object.values(sensors);
    set("available", `${all.filter((a) => a.supported).length} of ${all.length} supported`);
    set(
      "matrix",
      all
        .map((a) => {
          const status =
            a.state === "Receiving" &&
            a.name !== "Screen orientation" &&
            now - a.last > (["Altitude", "Geolocation"].includes(a.name) ? 30000 : 3000)
              ? "Stale"
              : a.state;
          return `<tr><td>${a.name}</td><td class="${a.supported ? "ok" : ""}">${a.supported ? "Supported" : "Unsupported"}</td><td>${a.supported ? a.permission : "—"}</td><td class="${status === "Receiving" ? "ok" : ""}">${status === "Waiting" ? "Waiting for readings" : status}</td></tr>`;
        })
        .join(""),
    );
  }
  if (!el("compass").hidden) {
    set("dial", dial(s.angle));
    set("bearing", metrics(orientation));
    set(
      "angles",
      metrics({
        Source: s.source || "—",
        Pitch: deg(s.orientation.beta),
        Roll: deg(s.orientation.gamma),
        "Circular mean": deg(mean),
        "Circular dispersion": s.angles.length > 1 ? deg(dispersion) : "—",
        Stability: warning,
      }) +
        "<pre>" +
        JSON.stringify(s.orientation, null, 2) +
        "</pre>",
    );
  }
  if (!el("survey").hidden)
    set("preview", metrics({ "Mean heading": deg(mean), Quality: warning }));
  if (!el("inspector").hidden) {
    set(
      "counts",
      s.samples.length +
        " / 3000 buffered · " +
        Object.values(sensors)
          .filter((a) => a.times.length > 1)
          .map(
            (a) =>
              a.name +
              " " +
              fmt(
                ((a.times.length - 1) * 1000) / (a.times[a.times.length - 1] - a.times[0]),
                " Hz",
              ),
          )
          .join(" · "),
    );
    const filter = input("filter").value;
    const events = JSON.stringify(
      (filter ? s.samples.filter((a) => a.source === filter) : s.samples).slice(-30).reverse(),
      null,
      2,
    );
    if (el("events").textContent !== events) el("events").textContent = events;
  }
}
let edit = -1;
const form = el("capture") as HTMLFormElement;
input("side").onchange = () => {
  input("custom").hidden = input("side").value !== "Custom";
};
form.onreset = () => {
  edit = -1;
  el("save").textContent = "Capture bearing";
  input("custom").hidden = true;
};
function persist() {
  void surveys(saved.slice()).catch(() =>
    notice("Could not save. Export before reloading to check for changes in another tab."),
  );
  form.reset();
  list();
}
function reading() {
  const { mean, warning, dispersion } = recent();
  if (mean === null) {
    notice("Wait for a heading before capturing.");
    return;
  }
  return {
    bearing: mean,
    confidence: warning,
    dispersion: s.angles.length > 1 ? dispersion : null,
    count: s.angles.length,
    position: s.latest && Date.now() - s.latest.timestamp < 30000 ? s.latest : null,
    timestamp: Date.now(),
    source: s.source,
    reference: s.reference,
  };
}
form.onsubmit = (e) => {
  e.preventDefault();
  const name = input("custom").hidden ? input("side").value : input("custom").value.trim();
  if (!name || name.length > 1000 || input("notes").value.length > 1000)
    return notice("Enter a name and keep each field under 1,001 characters.");
  if (edit < 0 && saved.length >= 500)
    return notice("Export or delete a survey before adding more.");
  const data = edit < 0 ? reading() : saved[edit];
  if (!data) return;
  saved[edit < 0 ? saved.length : edit] = { ...data, name, notes: input("notes").value };
  persist();
};
function list() {
  el("rose").innerHTML = saved.length
    ? dial(
        null,
        saved.map((f) => f.bearing),
      )
    : "";
  el("list").innerHTML =
    saved
      .map((f, i) => {
        const opposite = (
          { Front: "Rear", Rear: "Front", Left: "Right", Right: "Left" } as Record<string, string>
        )[f.name];
        const conflict = saved.some(
          (a) => a.name === opposite && Math.abs(wrap(a.bearing - f.bearing) - 180) > 20,
        );
        return `<div><b>${i + 1}. ${escapeText(f.name)} · ${deg(f.bearing)}</b>
 ${conflict ? '<p class="warn">Opposing bearings differ from 180° by over 20°.</p>' : ""}
 <p>${escapeText(f.source)} · ${escapeText(f.reference)} · ${escapeText(f.confidence)} · σ ${deg(f.dispersion)} · ${f.count} samples<br>${date(f.timestamp)}<br>${f.position ? `${coords(f.position)} ± ${fmt(f.position.accuracy, " m")}` : "No recent position"}</p><p>${escapeText(f.notes)}</p>
 <button data-id="${i}">Add to Captures</button> <button data-id="${i}">Edit</button> <button data-id="${i}">Repeat</button> <button data-id="${i}">Delete</button></div>`;
      })
      .join("") || "No saved measurements yet.";
}
el("list").onclick = async (e) => {
  const b = e.target as HTMLElement;
  if (!b.dataset.id) return;
  const i = Number(b.dataset.id),
    f = saved[i];
  if (b.textContent === "Add to Captures") {
    try {
      const { items } = await legacy(bundle([f]));
      await add(items[0]);
      notice("Saved to Fielding Captures");
    } catch {
      notice("Could not save. Check for a duplicate or unavailable storage.");
    }
    return;
  }
  if (b.textContent === "Edit") {
    edit = i;
    input("side").value = f.name;
    if (!input("side").value || f.name === "Custom") {
      input("side").value = "Custom";
      input("custom").value = f.name;
    }
    input("custom").hidden = input("side").value !== "Custom";
    input("notes").value = f.notes;
    el("save").textContent = "Save changes";
    form.scrollIntoView();
    return;
  }
  if (b.textContent === "Repeat") {
    const data = reading();
    if (!data) return;
    saved[i] = { ...f, ...data };
  } else saved.splice(i, 1);
  persist();
};
function download(text: string, ext: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  link.download = `geo-lab.${ext}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}
const json = () => JSON.stringify(bundle(saved, s.samples), null, 2);
el("json").onclick = () => download(json(), "json");
el("yaml").onclick = () => download(`---\n${json()}\n`, "yaml");
el("rawFix").onclick = () =>
  download(
    JSON.stringify(
      bundle(
        [],
        s.fixes.map((f) => ({ ...f, source: "Geolocation" })),
      ),
    ),
    "json",
  );
el("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText(json());
    notice("Copied");
  } catch {
    notice("Clipboard unavailable. Download JSON instead.");
  }
};
el("csv").onclick = () => {
  const columns = Array.from(new Set(s.samples.flatMap((a) => Object.keys(a))));
  const rows = s.samples.map((a) =>
    columns
      .map((k) =>
        k in a
          ? `"${(typeof a[k] === "string" ? a[k] : JSON.stringify(a[k])).replaceAll('"', '""')}"`
          : "",
      )
      .join(","),
  );
  download([columns.join(","), ...rows].join("\r\n"), "csv");
};
el("import").onclick = () => input("file").click();
input("file").onchange = async () => {
  const file = input("file").files?.[0];
  if (!file) return;
  try {
    if (file.size > 8000000) throw Error("Oversized file");
    const rows = parse((await file.text()).replace(/^---\s*/, ""));
    if (!rows.length || rows.length + saved.length > 500) throw Error("Unsupported survey count");
    saved.push(...rows);
    persist();
    notice("Surveys imported");
  } catch {
    notice("Invalid Geo Lab JSON or YAML file");
  }
  input("file").value = "";
};
el("clear").onclick = async () => {
  if (
    confirm(
      "Delete all Fielding Geo surveys and readings? Separate copies in Captures will remain.",
    )
  ) {
    stop();
    try {
      await surveys([]);
    } catch {
      notice("Storage unavailable");
      return;
    }
    location.reload();
  }
};
input("filter").innerHTML = `<option value="">All sources</option>${Object.keys(sensors)
  .filter((k) => k !== "Altitude")
  .map((k) => `<option>${k}</option>`)
  .join("")}`;
el("units").textContent = JSON.stringify(units, null, 2);
el("pause").onclick = () => {
  s.paused = !s.paused;
  if (!s.paused) for (const sensor of Object.values(sensors)) sensor.times = [];
  el("pause").textContent = s.paused ? "Resume" : "Pause";
};
function suspend() {
  stop();
  input("consent").checked = false;
  render();
}
window.addEventListener("pagehide", suspend);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) suspend();
});
const main = document.querySelector("main") as HTMLElement;
main.inert = true;
surveys()
  .then((items) => {
    saved = items;
  })
  .catch(() => notice("Saved surveys unavailable"))
  .finally(() => {
    main.inert = false;
    window.addEventListener("hashchange", route);
    list();
    route();
    setInterval(render, 200);
  });
