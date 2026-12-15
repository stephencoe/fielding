import { transfer } from "./explore.js";
import { add } from "./matrix.js";
import { compareReports, registry, retainReport, runSuite } from "./suite.js";
import { raw } from "./ui.js";

const $ = (key) => document.getElementById(key);
const format = (data) => JSON.stringify(data, null, 2);
const label = (report) =>
  new Date(report.started).toLocaleString() +
  " · " +
  (report.results.length === 1 ? report.results[0].title : "Guided suite");
function publish(device, result) {
  const status =
    { successful: "verified", cancelled: "unknown", skipped: "not-tested" }[result.status] ??
    result.status;
  const data = {
    time: result.ended ?? result.started,
    decoded: {
      status: result.status,
      metrics: result.metrics,
      parameters: result.parameters,
      error: result.error,
      reason: result.reason,
    },
    provenance: "Diagnostics · see session for raw data",
  };
  add(device, `Diagnostics · ${result.title}`, status, result.id, data);
  if (result.reports.length)
    add(device, `Identity · ${result.title}`, "observed", result.id, {
      time: data.time,
      decoded: result.reports,
      provenance: "User report",
    });
}
function prompt(panel, signal, read) {
  signal.throwIfAborted();
  panel.hidden = false;
  return new Promise((resolve) => {
    const finish = (value) => {
      panel.hidden = true;
      panel.onsubmit = null;
      signal.removeEventListener("abort", cancel);
      resolve(value);
    };
    const cancel = () => finish(null);
    signal.addEventListener("abort", cancel, { once: true });
    panel.onsubmit = (e) => {
      e.preventDefault();
      finish(e.submitter?.value === "skip" ? null : read());
    };
    panel.querySelector("select,button").focus();
  });
}
function choose(_kind, paths, signal) {
  $("diagnosticPath").replaceChildren(...paths.map((path) => new Option(path, path)));
  return prompt($("pickPath"), signal, () => $("diagnosticPath").value);
}
function report(signal) {
  $("controllerNote").value = "";
  $("controllerOutcome").selectedIndex = 0;
  return prompt($("controllerForm"), signal, () => ({
    outcome: $("controllerOutcome").value,
    note: $("controllerNote").value,
  }));
}
function exportButtons(parent, value, name, download) {
  for (const action of ["Copy", "Export"]) {
    const button = document.createElement("button");
    button.textContent = `${action} ${name}`;
    button.onclick = () => (action === "Copy" ? transfer(value) : download(`ble-${name}`, value));
    parent.append(button);
  }
}
function showResult(parent, result, download) {
  const row = document.createElement("details"),
    title = document.createElement("summary");
  title.textContent = `${result.title} · ${result.status}`;
  title.dataset.status = result.status;
  row.append(title);
  const metrics = document.createElement("pre");
  metrics.textContent = format({
    started: new Date(result.started).toISOString(),
    elapsedMs: result.ended - result.started,
    parameters: result.parameters,
    metrics: result.metrics,
    error: result.error,
    reason: result.reason,
    warning: result.experimentWarning,
    userReports: result.reports,
  });
  row.append(metrics);
  raw(row, `Raw observations (${result.raw.length})`, result.raw);
  if (result.experiment) raw(row, "Experiment timeline", result.experiment);
  exportButtons(row, result, result.id, download);
  parent.append(row);
}
export function initSuite({ selection, save, feed, download, occupied }) {
  let active, marker, timer;
  const memory = new Map();
  const notice = (text) => ($("diagnosticNotice").textContent = text);
  const plan = () =>
    $("diagnosticTest").value === "all"
      ? registry
      : registry.filter((item) => item.id === $("diagnosticTest").value);
  for (const item of registry) $("diagnosticTest").add(new Option(item.title, item.id));
  function prerequisites() {
    $("requirements").replaceChildren();
    for (const item of plan()) {
      const li = document.createElement("li");
      li.textContent = `${item.title} — ${item.prerequisites}`;
      $("requirements").append(li);
    }
    $("seconds").parentElement.hidden = !plan().some((test) => test.parameters.includes("seconds"));
  }
  $("diagnosticTest").onchange = prerequisites;
  prerequisites();
  function history() {
    const { id, profile } = selection();
    return memory.get(id) ?? profile?.reports ?? [];
  }
  function display() {
    const sessions = history();
    const current = sessions[+$("sessionPick").value],
      previous = sessions[+$("comparePick").value];
    const panel = $("diagnosticResults");
    panel.replaceChildren();
    if (!current) {
      panel.textContent = "No diagnostic sessions for this device.";
      return;
    }
    exportButtons(panel, current, "report", download);
    if (previous && previous !== current) {
      const pre = document.createElement("pre");
      pre.textContent = format(compareReports(current, previous));
      panel.append(pre);
    }
    for (const item of current.results) showResult(panel, item, download);
  }
  function refresh() {
    const sessions = history();
    const entries = () => sessions.map((r, i) => new Option(label(r), i)).reverse();
    $("sessionPick").replaceChildren(...entries());
    $("comparePick").replaceChildren(new Option("No comparison", "-1"), ...entries());
    display();
  }
  $("sessionPick").onchange = $("comparePick").onchange = display;
  const cancel = () => active?.abort();
  $("cancelRun").onclick = cancel;
  $("suiteStop").onclick = cancel;
  $("addAction").onclick = () => {
    const text = $("physicalAction").value.trim();
    if (marker && text) {
      if (marker(text) === false) return notice("Marker limit reached.");
      $("physicalAction").value = "";
      notice(`Marked · ${text}`);
    }
  };
  function lock(value) {
    for (const key of [
      "runOptions",
      "fieldingCapture",
      "selection",
      "inspect",
      "reuse",
      "tools",
      "experiments",
      "gatt",
      "timeConnect",
      "start",
      "stop",
      "grant",
      "connect",
      "watch",
      "unwatch",
      "capture",
      "pairing",
      "readAll",
      "sessionPick",
      "comparePick",
    ])
      $(key).inert = value;
    for (const el of document.querySelectorAll('[data-panel="profile"],#devices,#baseline'))
      el.inert = value;
    $("cancelRun").hidden = $("suiteStop").hidden = !value;
  }
  $("runSuite").onclick = async () => {
    if (active) return;
    const { device, id, profile } = selection();
    if (!device)
      return notice(
        "Choose or reuse an authorised device first. A saved ID alone cannot access Bluetooth.",
      );
    if (document.hidden || occupied() || device.gatt?.connected)
      return notice(
        "Keep this page visible. Stop recording, then disconnect any manual link or watch first.",
      );
    if (!$("authorised").checked) return notice("Confirm authorisation before running.");
    active = new AbortController();
    const run = active;
    navigator.permissions
      ?.query({ name: "bluetooth", deviceId: id })
      .then((permission) => {
        permission.addEventListener(
          "change",
          () => {
            if (permission.state === "denied") run.abort();
          },
          { signal: run.signal },
        );
      })
      .catch(() => {});
    lock(true);
    const started = Date.now();
    const elapsed = () =>
      ($("elapsed").textContent = `${Math.floor((Date.now() - started) / 1000)} s elapsed`);
    elapsed();
    timer = setInterval(elapsed, 500);
    notice(
      profile
        ? "Results will be saved locally."
        : "Temporary results only. Save a labelled profile before running for persistence.",
    );
    $("diagnosticResults").replaceChildren();
    try {
      const result = await runSuite(plan(), {
        device,
        signal: active.signal,
        seconds: $("seconds").value,
        approve(label, signal) {
          if (document.hidden || location.hash !== "#diagnostics") return false;
          $("approvalText").textContent = label;
          $("proceed").textContent = label.startsWith("Connect") ? "Connect now" : "Start step";
          return prompt($("approval"), signal, () => true);
        },
        choose,
        report,
        feed,
        progress(test, operation, n, total) {
          $("runProgress").max = total;
          $("runProgress").value = n - 1;
          $("currentStep").textContent = `${n} / ${total} · ${test.title} · ${operation}`;
        },
        mark(fn) {
          marker = fn;
          $("physicalPanel").hidden = !fn;
        },
        completed(item) {
          $("runProgress").value++;
          showResult($("diagnosticResults"), item, download);
        },
      });
      $("currentStep").textContent = result.results.some(
        (r) => r.status === "cancelled" || r.reason === "Run stopped",
      )
        ? "Run stopped"
        : "Run complete";
      for (const item of result.results) publish(id, item);
      const reports = [...history(), result].slice(-5);
      memory.set(id, reports);
      if (profile) {
        await save(id, (p) => retainReport(p, result));
        memory.delete(id);
        notice("Report saved to this profile.");
      }
    } catch (e) {
      notice(`Check results before leaving. ${e.message}`);
    } finally {
      clearInterval(timer);
      elapsed();
      run.abort();
      active = null;
      $("authorised").checked = false;
      lock(false);
      refresh();
    }
  };
  return {
    cancel,
    refresh,
    forget: (key) => (key ? memory.delete(key) : memory.clear()),
    active: () => !!active,
    restore(p) {
      for (const r of p.reports ?? []) for (const item of r.results) publish(p.id, item);
    },
    reset() {
      refresh();
      $("authorised").checked = false;
      notice("");
      $("elapsed").textContent = "";
      $("currentStep").textContent = "";
      $("runProgress").value = 0;
    },
  };
}
