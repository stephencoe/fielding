import { changes } from "./dashboard.js";
import { classify, instance, properties, summary } from "./evidence.js";
import { hex, observe } from "./model.js";
import { Link } from "./scanner.js";
import { Recorder } from "./session.js";

const now = () => performance.now();
const errorInfo = (e) => ({ name: e.name, message: e.message });
export function outcome(e) {
  if (e.name === "AbortError") return "cancelled";
  if (e.name === "Skip") return "skipped";
  const status = classify(e);
  return status === "unknown" ? "failed" : status;
}
function skip(message) {
  throw Object.assign(Error(message), { name: "Skip" });
}
export function bounded(work, signal, ms) {
  signal.throwIfAborted();
  let timer, abort;
  const interrupted = new Promise((_resolve, reject) => {
    abort = () => reject(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
    timer = setTimeout(() => reject(new DOMException("Step timed out", "TimeoutError")), ms);
  });
  return Promise.race([
    interrupted,
    Promise.resolve().then(() => {
      signal.throwIfAborted();
      return work();
    }),
  ]).finally(() => {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
  });
}
export function pause(ms, signal) {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", stop);
      resolve();
    }, ms);
    signal.addEventListener("abort", stop, { once: true });
  });
}
export function timings(samples) {
  const times = samples.filter((s) => !s.error).map((s) => s.ms);
  const deltas = times.slice(1).map((v, i) => Math.abs(v - times[i]));
  return {
    ...summary(times, samples.length - times.length),
    attempts: samples.length,
    successRate: samples.length ? times.length / samples.length : null,
    jitterMs: deltas.length ? deltas.reduce((a, b) => a + b, 0) / deltas.length : null,
  };
}
const intervals = (items) => items.slice(1).map((r, i) => r.time - items[i].time);
function bytesOf(packet) {
  const values = {};
  for (const field of ["serviceData", "manufacturerData"])
    for (const [key, value] of Object.entries(packet[field])) values[`${field}/${key}`] = value;
  return values;
}
export function baseline(packets) {
  const rssi = packets
    .map((p) => p.rssi)
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  const n = rssi.length;
  return {
    packets: packets.length,
    observedIntervalsMs: intervals(packets),
    rssi: {
      samples: n,
      min: rssi[0] ?? null,
      max: rssi.at(-1) ?? null,
      median: n ? (rssi[n >> 1] + rssi[(n - 1) >> 1]) / 2 : null,
      distribution: rssi,
    },
    advertisedUUIDs: [
      ...new Set(packets.flatMap((p) => [...p.uuids, ...Object.keys(p.serviceData)])),
    ],
    manufacturerIds: [...new Set(packets.flatMap((p) => Object.keys(p.manufacturerData)))],
    changes: packets.slice(1).flatMap((p, i) =>
      changes(bytesOf(packets[i]), bytesOf(p)).map((diff) => ({
        time: p.time,
        ...diff,
      })),
    ),
  };
}
export function compareReports(current, previous) {
  return current.results.map((r) => {
    const before = previous?.results.find((item) => item.id === r.id);
    return {
      test: r.id,
      current: {
        status: r.status,
        parameters: r.parameters,
        metrics: r.metrics,
      },
      previous: before
        ? {
            status: before.status,
            parameters: before.parameters,
            metrics: before.metrics,
          }
        : null,
    };
  });
}
export function retainReport(profile, report) {
  if (!profile || profile.id !== report.device) throw Error("Profile mismatch");
  return {
    ...profile,
    reports: [...(profile.reports ?? []), report].slice(-5),
  };
}

// Shared traversal keeps UUID occurrence paths consistent with the inspector.
export async function* inventory(groups, list, descriptors = true) {
  for (const [i, s] of groups.entries()) {
    const service = instance(groups, i);
    yield { type: "service", service, s };
    const characteristics = await list(s, "getCharacteristics", service);
    for (const [j, c] of characteristics.entries()) {
      const path = `${service}/${instance(characteristics, j)}`;
      yield {
        type: "characteristic",
        path,
        c,
        service,
        s,
        declared: properties(c.properties),
      };
      if (!descriptors) continue;
      const items = await list(c, "getDescriptors", path);
      for (const [k, d] of items.entries())
        yield {
          type: "descriptor",
          path: `${path}/${instance(items, k)}`,
          c,
          s,
          d,
        };
    }
  }
}

async function sample(ctx, operation, fn) {
  ctx.signal.throwIfAborted();
  ctx.progress(operation);
  const row = { time: Date.now(), operation };
  ctx.result.raw.push(row);
  const start = now();
  try {
    return await fn(row);
  } catch (e) {
    row.error = errorInfo(e);
    throw e;
  } finally {
    row.ms = Math.round(now() - start);
  }
}
async function approve(ctx, label) {
  ctx.signal.throwIfAborted();
  if (!(await ctx.approve?.(label, ctx.signal))) skip("Step not approved");
  ctx.signal.throwIfAborted();
}
async function connect(ctx) {
  if (ctx.server?.connected) return ctx.server;
  await approve(ctx, `Connect GATT for ${ctx.result.title}`);
  ctx.server = await sample(ctx, "connect", () => ctx.link.run(ctx.device.gatt, "connect"));
  return ctx.server;
}
async function discover(ctx, descriptors) {
  const server = await connect(ctx);
  const list = async (obj, method, path) =>
    sample(ctx, method, async (row) => {
      row.path = path;
      const items = await ctx.link.run(obj, method);
      row.uuids = items.map((x) => x.uuid);
      return items;
    });
  const groups = await list(server, "getPrimaryServices", "GATT");
  const choices = [];
  for await (const item of inventory(groups, list, descriptors)) {
    if (item.type === "characteristic") {
      choices.push(item);
      ctx.result.raw.push({
        time: Date.now(),
        path: item.path,
        properties: item.declared,
      });
    }
  }
  ctx.choices = choices;
  return {
    services: groups.length,
    characteristics: choices.length,
    descriptors: ctx.result.raw
      .filter((r) => r.operation === "getDescriptors")
      .reduce((n, r) => n + r.uuids.length, 0),
  };
}
async function characteristic(ctx, kind) {
  if (!ctx.choices) await discover(ctx, false);
  const items = ctx.choices.filter(({ declared: p }) =>
    kind === "read" ? p.read : p.notify || p.indicate,
  );
  if (!items.length) skip("No eligible authorised characteristic. Check service grants.");
  ctx.progress("Select a characteristic");
  const path = await ctx.choose(
    kind,
    items.map((i) => i.path),
    ctx.signal,
  );
  const choice = items.find((i) => i.path === path);
  if (!choice) skip("Characteristic selection skipped");
  ctx.result.parameters.path = path;
  return choice;
}
async function series(ctx, count, delay, operation, fn) {
  const rows = [];
  let failures = 0;
  const start = now();
  for (let i = 0; i < count; i++) {
    if (i) await ctx.wait(delay, ctx.signal);
    ctx.signal.throwIfAborted();
    try {
      if (operation === "reconnect")
        await approve(ctx, `Connect GATT · attempt ${i + 1} of ${count}`);
      await sample(ctx, operation, async (row) => {
        rows.push(row);
        ctx.progress(`${operation} ${i + 1} / ${count}`);
        await fn(row, i);
      });
      failures = 0;
    } catch (e) {
      if (ctx.signal.aborted || outcome(e) !== "failed") throw e;
      if (++failures >= 2) {
        ctx.fatal = true;
        throw e;
      }
    } finally {
      ctx.result.metrics = timings(rows);
    }
  }
  ctx.result.metrics.elapsedMs = Math.round(now() - start);
  if (rows.some((r) => r.error))
    throw Error("One or more attempts failed. See individual outcomes.");
}
async function reads(ctx) {
  const { c } = await characteristic(ctx, "read");
  await series(ctx, 10, 1000, "readValue", async (row) => {
    row.hex = hex(await ctx.link.run(c, "readValue"));
  });
}
async function notifications(ctx) {
  const { c } = await characteristic(ctx, "notify");
  const data = [];
  let received = 0;
  const signal = ctx.signal;
  const listener = (e) => {
    if (signal.aborted) return;
    received++;
    if (data.length >= 200) return;
    const row = { time: Date.now(), hex: hex(e.target.value) };
    data.push(row);
    ctx.result.raw.push(row);
  };
  await sample(ctx, "startNotifications", () => ctx.link.toggle(c, listener));
  const start = now();
  try {
    ctx.progress("Listening for notifications");
    await ctx.wait(ctx.seconds * 1000, ctx.signal);
  } finally {
    const elapsedMs = now() - start;
    ctx.result.metrics = {
      events: received,
      retained: data.length,
      elapsedMs,
      hz: elapsedMs ? (received * 1000) / elapsedMs : null,
      intervalsMs: intervals(data),
      changes: data.slice(1).flatMap((r, i) =>
        changes({ value: data[i].hex }, { value: r.hex }).map((diff) => ({
          time: r.time,
          ...diff,
        })),
      ),
    };
    if (!ctx.signal.aborted && !ctx.link.abort.signal.aborted)
      await sample(ctx, "stopNotifications", () => ctx.link.toggle(c, listener));
  }
}

async function watch(ctx, mode) {
  const packets = [],
    rec = new Recorder();
  const interaction = mode === "interaction";
  const recovery = mode === "recovery";
  if (interaction) ctx.release();
  if (recovery) await connect(ctx);
  let start,
    received = 0;
  const signal = ctx.signal;
  const receive = (e) => {
    if (start == null || signal.aborted || e.device.id !== ctx.device.id) return;
    received++;
    if (packets.length >= 200) return;
    const r = observe(null, e);
    const packet = {
      time: r.lastSeen,
      name: e.name ?? null,
      appearance: e.appearance ?? null,
      rssi: r.rssi,
      txPower: r.txPower,
      uuids: r.uuids,
      manufacturerData: r.manufacturerData,
      serviceData: r.serviceData,
    };
    packets.push(packet);
    ctx.result.raw.push(packet);
    if (interaction) {
      try {
        rec.add("advertisement", bytesOf(packet));
      } catch (e) {
        ctx.result.experimentWarning = e.message;
      }
    }
  };
  const release = ctx.feed?.(receive);
  try {
    if (!release) await sample(ctx, "watchAdvertisements", () => ctx.link.watch(receive));
    start = Date.now();
    if (recovery) {
      ctx.result.raw.push({ operation: "disconnect", time: start });
      ctx.release(true);
    }
    ctx.progress(
      recovery ? "Waiting for advertisements after disconnect" : "Observing advertisements",
    );
    if (interaction) {
      rec.start({});
      ctx.mark((note) => {
        const time = Date.now();
        if (ctx.result.reports.length >= 100) return false;
        ctx.result.reports.push({ time, note, source: "User" });
        try {
          rec.add("marker", packets.length ? bytesOf(packets.at(-1)) : {}, note);
        } catch (e) {
          ctx.result.experimentWarning = e.message;
        }
      });
    }
    await ctx.wait(ctx.seconds * 1000, ctx.signal);
  } finally {
    release?.();
    if (!release && !ctx.signal.aborted) ctx.link.unwatch();
    if (recovery) ctx.release();
    if (interaction) {
      ctx.mark(null);
      ctx.result.experiment = rec.export();
      ctx.result.metrics = {
        ...baseline(packets),
        hypotheses: rec.events.flatMap((e, i) => {
          const replay = rec.replay(i);
          return replay.hypothesis
            ? [
                {
                  time: e.time,
                  hypothesis: replay.hypothesis,
                  diff: replay.diff,
                },
              ]
            : [];
        }),
      };
    } else if (recovery)
      ctx.result.metrics = {
        observed: packets.length > 0,
        firstObservationMs: packets.length ? packets[0].time - start : null,
      };
    else ctx.result.metrics = baseline(packets);
    Object.assign(ctx.result.metrics, {
      packets: received,
      retained: packets.length,
      source: release ? "scan" : "watch",
    });
  }
}
async function reconnect(ctx) {
  ctx.release();
  await ctx.wait(2000, ctx.signal);
  await series(ctx, 3, 2000, "reconnect", async (_row, i) => {
    ctx.server = await ctx.link.run(ctx.device.gatt, "connect");
    if (i < 2) ctx.release();
  });
}
async function coexist(ctx) {
  await connect(ctx);
  ctx.progress("Try a normal action in the manufacturer app, then report the outcome");
  const report = await ctx.report(ctx.signal);
  if (!report) skip("No user report");
  ctx.result.reports.push({ time: Date.now(), source: "User", ...report });
  ctx.result.metrics = { connectedAtReport: !!ctx.server.connected };
}

const step = (id, title, prerequisites, parameters, schema, execute) => ({
  id,
  title,
  prerequisites,
  parameters,
  schema,
  execute,
});
export const registry = [
  step(
    "baseline",
    "Advertisement baseline",
    "Start a foreground scan or grant advertisement watch access. Keep the device nearby.",
    ["seconds"],
    ["packets", "rssi", "observedIntervalsMs", "changes"],
    (c) => watch(c, "baseline"),
  ),
  step(
    "connection",
    "Connection probe",
    "Choose an authorised device with GATT access. Start disconnected.",
    [],
    ["latencyMs"],
    async (c) => {
      await connect(c);
      c.result.metrics = { latencyMs: c.result.raw.at(-1).ms };
    },
  ),
  step(
    "inventory",
    "Service inventory",
    "Grant the relevant services in the chooser. Only authorised services are visible.",
    [],
    ["services", "characteristics", "descriptors"],
    async (c) => {
      c.result.metrics = await discover(c, true);
    },
  ),
  step(
    "reads",
    "Responsiveness",
    "Pick a readable characteristic. Ten serial reads separated by one second measure GATT response time, not radio ping or packet loss.",
    ["path"],
    ["medianMs", "minMs", "maxMs", "jitterMs", "successRate"],
    reads,
  ),
  step(
    "notifications",
    "Notification monitor",
    "Select an authorised notify or indicate characteristic. A quiet window is inconclusive.",
    ["path", "seconds"],
    ["events", "hz", "intervalsMs", "changes"],
    notifications,
  ),
  step(
    "recovery",
    "Recovery",
    "Connect, disconnect and observe with a scan or watch. No observation is inconclusive.",
    ["seconds"],
    ["observed", "firstObservationMs"],
    (c) => watch(c, "recovery"),
  ),
  step(
    "reconnect",
    "Reconnection",
    "Approve each of three connection attempts, at least two seconds apart.",
    [],
    ["attempts", "medianMs", "successRate"],
    reconnect,
  ),
  step(
    "interaction",
    "Physical interaction",
    "Use a foreground scan or watch. Mark a button press or setting change during observation. Timing is only a hypothesis.",
    ["seconds"],
    ["packets", "hypotheses"],
    (c) => watch(c, "interaction"),
  ),
  step(
    "coexist",
    "Controller coexistence",
    "While connected, try the manufacturer app on another device or in split screen. Keep Fielding visible. Report what happened.",
    [],
    ["connectedAtReport"],
    coexist,
  ),
];

export async function runSuite(plan, options) {
  const { device, signal, progress = () => {}, completed = () => {} } = options;
  const seconds = Math.min(120, Math.max(1, Math.round(Number(options.seconds) || 30)));
  const report = {
    version: 1,
    device: device.id,
    started: Date.now(),
    results: [],
  };
  let failures = 0,
    halted = false,
    link;
  const ctx = {
    ...options,
    device,
    seconds,
    wait: options.wait ?? pause,
    mark: options.mark ?? (() => {}),
    release(preserveWatch = false) {
      ctx.server = null;
      ctx.choices = null;
      if (preserveWatch) link.disconnectForRecovery();
      else {
        const previous = link;
        link = null;
        previous?.close();
      }
    },
  };
  let controller;
  Object.defineProperty(ctx, "link", {
    get() {
      ctx.signal.throwIfAborted();
      if (!link) {
        const current = new Link(device, () => {
          if (link === current) {
            ctx.fatal = true;
            controller.abort(
              new DOMException("Unexpected disconnect or GATT timeout", "NetworkError"),
            );
          }
        });
        link = current;
      }
      return link;
    },
  });
  try {
    for (const test of plan) {
      const result = {
        version: 1,
        device: device.id,
        id: test.id,
        title: test.title,
        started: Date.now(),
        status: "skipped",
        parameters: test.parameters.includes("seconds") ? { seconds } : {},
        metrics: {},
        raw: [],
        reports: [],
      };
      report.results.push(result);
      if (halted || signal.aborted) {
        result.reason = "Run stopped";
        result.ended = result.started;
        continue;
      }
      controller = new AbortController();
      const abort = () => controller.abort(signal.reason);
      signal.addEventListener("abort", abort, { once: true });
      ctx.signal = controller.signal;
      ctx.result = result;
      ctx.progress = (operation) => progress(test, operation, report.results.length, plan.length);
      ctx.progress(test.prerequisites);
      try {
        await bounded(
          async () => {
            if (plan.length > 1) await approve(ctx, `Start ${test.title} · ${test.prerequisites}`);
            return test.execute(ctx);
          },
          ctx.signal,
          options.timeoutMs ?? 90000 + seconds * 1000,
        );
        ctx.signal.throwIfAborted();
        for (const field of test.schema)
          if (!Object.hasOwn(result.metrics, field)) throw Error(`Missing result field ${field}`);
        result.status = "successful";
        failures = 0;
      } catch (e) {
        result.status = outcome(e);
        result.error = errorInfo(e);
        if (["failed", "denied"].includes(result.status)) failures++;
        if (
          e.name === "TimeoutError" ||
          e.name === "AbortError" ||
          result.status === "denied" ||
          ctx.fatal ||
          failures >= 2 ||
          signal.aborted
        )
          halted = true;
        controller.abort(e);
        ctx.release();
      } finally {
        signal.removeEventListener("abort", abort);
        result.ended = Date.now();
        completed(result);
      }
    }
  } finally {
    ctx.release();
    report.ended = Date.now();
  }
  return report;
}
