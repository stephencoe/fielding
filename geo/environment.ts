import { type Capture, destination, finite, incidence, type Point, sun } from "./math.ts";
import { state } from "./sensors.ts";
import { el, escapeText, fmt, input, metrics, notice } from "./ui.ts";
import { dirs } from "./visual.ts";

const date = input("date");
function point() {
  const latitude = input("lat").valueAsNumber,
    longitude = input("lon").valueAsNumber;
  if (Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180) return { latitude, longitude };
}
const clock = (t: number) => new Date(t).toTimeString().slice(0, 5);
function day(p: Point, t: number) {
  const start = new Date(t);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(start.getDate() + 1);
  const path: (ReturnType<typeof sun> & { t: number })[] = [];
  for (let i = +start; i < +end; i += 60000) path.push({ ...sun(p, i), t: i });
  const rise = path.find((s, i) => i && s.elevation >= -0.833 && path[i - 1].elevation < -0.833);
  const set = path.find((s, i) => i && s.elevation < -0.833 && path[i - 1].elevation >= -0.833);
  return {
    path,
    rise: rise ? clock(rise.t) : "—",
    set: set ? clock(set.t) : "—",
    hours: (path.filter((s) => s.elevation >= -0.833).length / 60).toFixed(1),
  };
}
let live = true;
export function environment(saved: () => Capture[]) {
  function render() {
    const p = point(),
      out = el("solar"),
      t = Date.parse(date.value);
    if (!p || !finite(t)) {
      out.textContent = "Choose a point and time.";
      return;
    }
    const s = sun(p, t),
      d = day(p, t);
    let html = metrics({
      "Azimuth · true": fmt(s.azimuth, "°"),
      Elevation: fmt(s.elevation, "°"),
      Sunrise: d.rise,
      Sunset: d.set,
    });
    const x = (i: number) => 10 + (300 * i) / d.path.length,
      y = (v: number) => 110 - v;
    html += `<svg viewBox="0 0 320 134" width="100%" role="img" aria-label="Solar elevation from midnight to midnight"><path d="M10 20H310M10 65H310M10 110H310" stroke="var(--line)"/><polyline points="${d.path.map((a, i) => `${x(i)},${y(Math.max(0, a.elevation))}`).join(" ")}" fill="none" stroke="#e9ad51" stroke-width="2"/><circle cx="${x((t - d.path[0].t) / 60000)}" cy="${y(Math.max(0, s.elevation))}" r="4" fill="var(--accent)"/><text fill="var(--muted)" font-size="11" x="10" y="130">00:00<tspan x="145">Noon</tspan><tspan x="278">24:00</tspan></text></svg>`;
    html += "<h3>Seasonal sun paths</h3><p>Elevation from midnight to midnight on each date.</p>";
    for (const month of [2, 5, 8, 11]) {
      const a = new Date(new Date(t).getFullYear(), month, 21);
      const season = day(p, +a);
      const points = season.path
        .filter((_, i) => i % 5 === 0)
        .map(
          (v, i) =>
            `${10 + (300 * i * 5) / season.path.length},${55 - Math.max(0, v.elevation) / 2}`,
        )
        .join(" ");
      html += `<p>${a.toLocaleDateString(undefined, { month: "short", day: "numeric" })} · ${season.hours} h</p><svg aria-label="Seasonal elevation" viewBox="0 0 320 60" width="100%"><polyline stroke="var(--accent)" stroke-width="2" fill="none" points="${points}"/></svg>`;
    }
    for (const f of saved()) {
      const periods: string[] = [];
      let start = "";
      for (const a of d.path) {
        const lit = a.elevation > 0 && incidence(a, f.bearing) < 90;
        if (lit && !start) start = clock(a.t);
        if (!lit && start) {
          periods.push(`${start}–${clock(a.t)}`);
          start = "";
        }
      }
      if (start) periods.push(`${start}–24:00`);
      html += `<h3>${escapeText(f.name)}</h3><p>Incidence ${fmt(incidence(s, f.bearing), "°")} · Facing sun ${periods.join(", ") || "never"} · Reference ${escapeText(f.reference)}</p>`;
    }
    out.innerHTML = html;
  }
  function now() {
    const a = new Date();
    date.value = new Date(+a - a.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    render();
  }
  el("now").onclick = () => {
    live = true;
    now();
  };
  date.oninput = () => {
    live = false;
    render();
  };
  setInterval(() => {
    if (live && !el("environment").hidden) now();
  }, 30000);
  let pending = 0;
  let request: AbortController | undefined;
  function cancel() {
    pending++;
    request?.abort();
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) cancel();
  });
  window.addEventListener("pagehide", cancel);
  input("consent").onchange = () => {
    if (!input("consent").checked) {
      cancel();
      el("terrain").textContent = "";
    }
  };
  function change() {
    cancel();
    el("terrain").textContent = "";
    render();
  }
  input("lat").oninput = input("lon").oninput = change;
  input("radius").onchange = change;
  el("use").onclick = () => {
    if (!state.latest) return notice("Enable location on Overview and wait for a fix.");
    input("lat").value = String(state.latest.latitude);
    input("lon").value = String(state.latest.longitude);
    change();
  };
  el("lookup").onclick = async () => {
    const p = point(),
      out = el("terrain"),
      radius = Number(input("radius").value);
    if (!p || !input("consent").checked)
      return notice("Choose a valid point and allow coordinate sharing first.");
    cancel();
    const id = pending;
    const controller = new AbortController();
    request = controller;
    const timer = setTimeout(() => controller.abort(), 15000);
    const points = [
      p,
      ...(radius
        ? dirs.flatMap((_, i) => [0.5, 1].map((k) => destination(p, i * 45, k * radius)))
        : []),
    ];
    const values = (key: keyof Point) => points.map((a) => a[key].toFixed(6)).join(",");
    out.textContent = "Looking up elevation…";
    try {
      const response = await fetch(
        `https://api.open-meteo.com/v1/elevation?latitude=${values("latitude")}&longitude=${values("longitude")}`,
        {
          referrerPolicy: "no-referrer",
          signal: controller.signal,
          credentials: "omit",
          redirect: "error",
        },
      );
      if (!response.ok) throw Error();
      const z = (await response.json()).elevation as number[];
      if (
        !Array.isArray(z) ||
        z.length !== points.length ||
        !z.every((v) => finite(v) && v >= -12000 && v <= 10000)
      )
        throw Error();
      if (id !== pending) return;
      const fix = state.latest;
      let html = metrics({
        "Open-Meteo": fmt(z[0], " m"),
        "Browser at fix": fmt(
          fix && fix.latitude === p.latitude && fix.longitude === p.longitude ? fix.altitude : null,
          " m",
        ),
      });
      if (radius) {
        const scale = Math.max(1, ...z.map((h) => Math.abs(h - z[0])));
        html += `<p>Profiles from centre to ${radius} m · relative height and average grade</p>`;
        dirs.forEach((name, i) => {
          const heights = [0, z[1 + i * 2] - z[0], z[2 + i * 2] - z[0]],
            delta = heights[2];
          html += `<div class="row"><b>${name}</b><svg width="100" height="46" viewBox="0 0 100 46"><path stroke="var(--line)" d="M0 23h100"/><polyline points="${heights.map((h, j) => `${50 * j},${23 - (21 * h) / scale}`).join(" ")}" stroke="var(--accent)" fill="none" stroke-width="2"/></svg><span>${fmt(delta, " m")} · ${fmt((delta * 100) / radius, "%")}</span></div>`;
        });
      }
      out.innerHTML = html;
    } catch {
      if (id === pending)
        out.textContent = "Elevation unavailable. Check your connection or try later.";
    } finally {
      clearTimeout(timer);
      if (request === controller) request = undefined;
    }
  };
  now();
  return () => (live ? now() : render());
}
