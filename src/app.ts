import { editor, library, snapshot } from "./captures";
import "./style.css";
import { available, type Feature, features, type Lab, labs } from "./core";

function element<K extends keyof HTMLElementTagNameMap>(name: K) {
  const node = document.querySelector(name);
  if (!node) throw Error(`Missing element ${name}`);
  return node;
}
const main = element("main");
const nav = element("nav");
const routes = ["Explore", "Captures", "Capabilities", "Settings"];
const paths = [
  "M12 2L22 12 12 22 2 12Z M12 9L15 12 12 15 9 12Z",
  "M4 4H20V9H4Z M5 9V21H19V9 M10 13H14",
  "M3 12H7L10 4 14 20 17 12H21",
  "M3 7H8 M12 7H21 M3 17H14 M18 17H21 M8 5H12V9H8Z M14 15H18V19H14Z",
];
nav.innerHTML = routes
  .map(
    (r, i) =>
      `<a href="#${r.toLowerCase()}"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[i]}"/></svg>${r}</a>`,
  )
  .join("");
const results = new Map<string, string>();
let stop = () => {};
function art(id: string) {
  const lines = Array.from({ length: 38 }, (_, i) => {
    const h = 3 + Math.abs(Math.sin(i * 1.7)) * 39 * Math.sin((i * Math.PI) / 38) ** 2;
    return `<path d="M${i * 5 + 7} ${55 - h}v${2 * h}"/>`;
  }).join("");
  const shape =
    id === "audio"
      ? lines
      : id === "geo"
        ? '<circle cx="100" cy="55" r="43"/><circle cx="100" cy="55" r="36" stroke-dasharray="1 5"/><path d="M82 85L94 49 118 25 106 61Z M94 49L106 61M45 55H66M134 55H155"/>'
        : '<circle cx="100" cy="55" r="42"/><circle cx="100" cy="55" r="30" stroke-dasharray="2 4"/><path d="M87 42L111 66 99 78V32L111 44 87 68M58 55H30M142 55H170"/>';
  return `<svg class="${id}" aria-hidden="true" viewBox="0 0 200 110">${shape}</svg>`;
}
const ready = (lab: Lab) => lab.required.every(available);
async function panel(lab: Lab) {
  main.innerHTML = `<a href="#explore">← Explore</a><h1>${lab.title}</h1><section>${art(lab.id)}<p>${lab.description}</p><p>Requires ${lab.permission}. ${lab.guidance}</p><output></output><button disabled>Start</button> <button disabled>Stop</button></section>`;
  if (lab.workbench) {
    const link = document.createElement("a");
    link.className = "workbench";
    link.href = lab.workbench;
    link.textContent = `Open ${lab.title} workbench →`;
    element("section").querySelector("svg")?.after(link);
  }
  const [begin, end] = main.querySelectorAll("button");
  const out = element("output");
  const host = element("section");
  const driver = await lab.load();
  if (!begin.isConnected) return;
  let controller: AbortController | undefined;
  let auxiliaryActive = false;
  const release = driver.mount?.(host, (active) => {
    auxiliaryActive = active;
    end.disabled = !active && !controller;
  });
  if (!ready(lab)) {
    stop = () => release?.();
    end.onclick = stop;
    out.textContent = "Required API unavailable here.";
    return;
  }
  const update = editor(host);
  function finish(message = "Stopped") {
    update();
    controller?.abort();
    controller = undefined;
    begin.disabled = false;
    end.disabled = !auxiliaryActive;
    out.textContent = message;
  }
  finish("Idle");
  stop = () => {
    finish();
    release?.();
  };
  end.onclick = stop;
  begin.onclick = async () => {
    const session = crypto.randomUUID();
    update();
    controller = new AbortController();
    const { signal } = controller;
    begin.disabled = true;
    end.disabled = false;
    out.textContent = "Waiting for access or data…";
    try {
      await driver.start(
        (value, payload) => {
          if (signal.aborted) return;
          if (!payload) {
            finish(value);
            return;
          }
          results.set(lab.id, lab.selection ? "Device selected" : "Measured");
          if (lab.selection) finish(`Selected · ${value}`);
          else out.textContent = `Live · ${value}`;
          update(snapshot(lab, session, payload));
        },
        signal,
        host,
      );
    } catch (error) {
      if (signal.aborted) return;
      const status =
        (error instanceof DOMException && error.name === "NotAllowedError") ||
        (error as { code?: number })?.code === 1
          ? "Permission denied"
          : "Operation failed or cancelled";
      results.set(lab.id, status);
      finish(status);
    }
  };
}
function render() {
  stop();
  stop = () => {};
  const route = location.hash.slice(1) || "explore";
  const lab = labs.find((item) => item.id === route);
  for (const link of nav.querySelectorAll("a"))
    link.setAttribute(
      "aria-current",
      link.hash === `#${lab ? "explore" : route}` ? "page" : "false",
    );
  if (lab) return void panel(lab);
  if (route === "settings") {
    main.innerHTML =
      "<h1>Settings</h1><section><h2>Appearance</h2><button>Toggle light / dark</button><p>Saved readings stay in Captures until deleted. Manage site permissions in browser settings.</p></section>";
    element("button").onclick = () => {
      const theme =
        getComputedStyle(document.documentElement).colorScheme === "dark" ? "light" : "dark";
      document.documentElement.style.colorScheme = theme;
      try {
        localStorage.setItem("fielding.theme", theme);
      } catch {}
    };
  } else if (route === "captures") library(main);
  else if (route === "capabilities") {
    main.innerHTML = `<h1>Capabilities</h1><p>API access alone cannot confirm hardware. Results reflect this visit.</p><section>${(
      Object.keys(features) as Feature[]
    )
      .map((key) => {
        const owner = labs.find((l) => l.required.includes(key));
        return `<div class="row">${key}<small>${(owner && results.get(owner.id)) || (available(key) ? "API available" : "Unavailable here")}</small></div>`;
      })
      .join("")}</section>`;
  } else
    main.innerHTML = `<h1>Explore</h1><p>A toolkit for the curious.</p><div class="grid">${labs.map((l, i) => `<a href="#${l.id}">${art(l.id)}<article><small>0${i + 1} &nbsp; / &nbsp; ${ready(l) ? "API available" : "Unavailable here"}</small><h2>${l.title} <span>↗</span></h2><p>${l.description}</p></article></a>`).join("")}</div><p>Hardware unverified until use. Access is requested on Start.</p>`;
}
try {
  document.documentElement.style.colorScheme = localStorage.getItem("fielding.theme") || "";
} catch {}
window.addEventListener("hashchange", render);
window.addEventListener("pagehide", () => stop());
document.addEventListener("visibilitychange", () => {
  if (document.hidden) stop();
});
render();
