import assert from "node:assert/strict";
import test from "node:test";
import { profile } from "../js/session.js";
import {
  baseline,
  compareReports,
  outcome,
  registry,
  retainReport,
  runSuite,
  timings,
} from "../js/suite.js";

function fixture() {
  const device = new EventTarget(),
    c = new EventTarget();
  const calls = [];
  const value = (n) => new DataView(Uint8Array.of(n).buffer);
  device.id = "fixture";
  device.gatt = {
    connected: false,
    connect() {
      calls.push("connect");
      this.connected = true;
      return this;
    },
    disconnect() {
      calls.push("disconnect");
      this.connected = false;
      device.dispatchEvent(new Event("gattserverdisconnected"));
    },
    getPrimaryServices() {
      return [{ uuid: "service", getCharacteristics: () => [c] }];
    },
  };
  Object.assign(c, {
    uuid: "characteristic",
    properties: { read: true, notify: true },
    readValue() {
      calls.push("read");
      return value(0);
    },
    getDescriptors: () => [{ uuid: "descriptor" }],
    startNotifications() {
      calls.push("subscribe");
    },
    stopNotifications() {
      calls.push("unsubscribe");
    },
  });
  let receive, mark;
  const controller = new AbortController();
  const options = {
    approve: async () => true,
    device,
    signal: controller.signal,
    choose: async (_, paths) => paths[0],
    seconds: 1,
    feed(listener) {
      receive = listener;
      return () => (receive = null);
    },
    mark(fn) {
      mark = fn;
    },
    report: async () => ({ outcome: "App worked" }),
    wait: async (ms) => {
      calls.push(ms);
      mark?.("button");
      for (const n of [1, 2]) {
        receive?.({
          device,
          rssi: 0,
          txPower: -128,
          manufacturerData: new Map([[1, value(n)]]),
        });
        c.value = value(n);
        c.dispatchEvent(new Event("characteristicvaluechanged"));
      }
    },
  };
  return { device, c, controller, calls, options };
}
const plan = (...ids) => registry.filter((x) => ids.includes(x.id));
test("guided sequence is serial, bounded and keeps reports separate", async () => {
  const { device, options, calls } = fixture();
  const r = await runSuite(registry, options);
  assert.deepEqual(
    r.results.map((x) => x.status),
    Array(9).fill("successful"),
  );
  const [base, connection, inventory, ping, monitor, recovery, reconnect, interaction, coexist] =
    r.results;
  assert.equal(base.metrics.packets, 2);
  assert.equal(base.raw[0].txPower, -128);
  assert.equal(base.metrics.rssi.min, 0);
  assert.equal(base.metrics.changes.length, 1);
  assert.ok(connection.metrics.latencyMs >= 0);
  assert.equal(inventory.metrics.descriptors, 1);
  assert.equal(ping.metrics.samples, 10);
  assert.equal(ping.parameters.path, "service/characteristic");
  assert.equal(calls.filter((x) => x === "read").length, 10);
  assert.equal(calls.filter((x) => x === 1000).length, 13);
  assert.equal(monitor.metrics.events, 2);
  assert.equal(monitor.metrics.changes.length, 1);
  assert.equal(calls.filter((x) => x === "unsubscribe").length, 1);
  assert.equal(recovery.metrics.observed, true);
  assert.equal(reconnect.metrics.attempts, 3);
  assert.ok(interaction.metrics.hypotheses.length);
  assert.equal(coexist.reports[0].source, "User");
  assert.equal(coexist.metrics.connectedAtReport, true);
  assert.equal(device.gatt.connected, false);
});
test("statistics distinguish zero, missing samples, jitter and failed requests", () => {
  const r = timings([{ ms: 0 }, { ms: 10 }, { error: {} }, { ms: 6 }]);
  assert.equal(r.medianMs, 6);
  assert.equal(r.jitterMs, 7);
  assert.equal(r.successRate, 0.75);
  assert.equal(baseline([]).rssi.median, null);
  assert.equal(timings([]).successRate, null);
});
test("aborting removes subscriptions and skips remaining tests", async () => {
  const { controller, options, calls, device } = fixture();
  options.wait = async () => controller.abort();
  const r = await runSuite(plan("notifications", "recovery"), options);
  assert.deepEqual(
    r.results.map((x) => x.status),
    ["cancelled", "skipped"],
  );
  assert.equal(calls.filter((v) => v === "unsubscribe").length, 1);
  assert.equal(device.gatt.connected, false);
});
test("unexpected disconnect aborts an outstanding step", async () => {
  const { options, device } = fixture();
  options.wait = async () => device.gatt.disconnect();
  const r = await runSuite(plan("reads", "notifications"), options);
  assert.deepEqual(
    r.results.map((x) => x.status),
    ["failed", "skipped"],
  );
});
test("two consecutive errors stop reads and the suite", async () => {
  const { options, c } = fixture();
  let attempts = 0;
  c.readValue = () => {
    attempts++;
    throw Error("synthetic");
  };
  const r = await runSuite(plan("reads", "notifications"), options);
  assert.equal(attempts, 2);
  assert.equal(r.results[0].metrics.errors, 2);
  assert.equal(r.results[1].status, "skipped");
});
test("timeouts cancel pending work and late connections are closed", async () => {
  const { options, device } = fixture();
  let resolve;
  device.gatt.connect = () => new Promise((r) => (resolve = r));
  const r = await runSuite(plan("connection", "inventory"), {
    ...options,
    timeoutMs: 12,
  });
  assert.equal(r.results[0].error.name, "TimeoutError");
  device.gatt.connected = true;
  resolve(device.gatt);
  await new Promise((r) => setImmediate(r));
  assert.equal(device.gatt.connected, false);
});
test("absent APIs, denied grants and skipped selections are distinct", async () => {
  for (const [name, want] of [
    ["NotAllowedError", "denied"],
    ["SecurityError", "denied"],
    ["NotSupportedError", "unsupported"],
    ["Absent", "unsupported"],
    ["Skip", "skipped"],
    ["NetworkError", "failed"],
  ])
    assert.equal(outcome({ name }), want);
  const { options } = fixture();
  options.feed = () => null;
  options.choose = () => null;
  const r = await runSuite(plan("baseline", "reads"), options);
  assert.deepEqual(
    r.results.map((x) => x.status),
    ["unsupported", "skipped"],
  );
});
test("report retention, comparison, profile updates and exact device boundaries", () => {
  let p = profile({ id: "x", label: "fixture", snapshots: [{}] });
  for (let i = 0; i < 6; i++)
    p = retainReport(p, {
      device: "x",
      results: [{ id: "inventory", metrics: { services: i } }],
    });
  p = profile(JSON.parse(JSON.stringify(p)), { state: "ignored" });
  assert.equal(p.reports.length, 5);
  assert.equal(p.snapshots.length, 1);
  const [row] = compareReports(p.reports[4], p.reports[0]);
  assert.equal(row.previous.metrics.services, 1);
  assert.equal(row.current.metrics.services, 5);
  assert.throws(() => retainReport(p, { device: "y" }));
});
test("registry accepts new steps without engine changes", async () => {
  const { options } = fixture();
  const plan = [
    {
      id: "example",
      parameters: [],
      schema: ["field"],
      execute: async (c) => {
        c.result.metrics.field = 0;
      },
    },
  ];
  assert.equal((await runSuite(plan, options)).results[0].status, "successful");
});
test("watch-only recovery survives intentional disconnect and cleans up its listener", async () => {
  const { device, options } = fixture();
  let signal;
  options.feed = () => null;
  device.watchAdvertisements = async (opts) => {
    signal = opts.signal;
  };
  options.wait = async () => {
    assert.equal(device.gatt.connected, false);
    assert.equal(signal.aborted, false);
    device.dispatchEvent(Object.assign(new Event("advertisementreceived"), { device, rssi: -45 }));
  };
  const r = await runSuite(plan("recovery"), options);
  assert.equal(r.results[0].metrics.observed, true);
  assert.equal(signal.aborted, true);
  assert.equal(r.results[0].status, "successful");
});
test("raw capture is bounded without losing totals or accepting other IDs", async () => {
  const { options, device } = fixture();
  options.feed = (listener) => {
    options.emit = listener;
    return () => (options.emit = null);
  };
  options.wait = async () => {
    options.emit({ device: { id: "other" } });
    for (let i = 0; i < 230; i++) options.emit({ device });
  };
  const r = await runSuite(plan("baseline"), options);
  assert.equal(r.results[0].raw.length, 200);
  assert.equal(r.results[0].metrics.packets, 230);
  assert.equal(options.emit, null);
});
test("cancellation during a foreground wait ends collection and clears callbacks", async () => {
  const { options, controller } = fixture();
  let released = false;
  options.feed = () => () => (released = true);
  delete options.wait;
  const pending = runSuite(plan("baseline", "connection"), options);
  setTimeout(() => controller.abort(), 5);
  const result = await pending;
  assert.equal(released, true);
  assert.deepEqual(
    result.results.map((r) => r.status),
    ["cancelled", "skipped"],
  );
});

test("no connection without approval, including every reconnection", async () => {
  const { options, calls } = fixture();
  delete options.approve;
  const result = await runSuite(plan("inventory"), options);
  assert.equal(result.results[0].status, "skipped");
  assert.equal(calls.includes("connect"), false);
  let requests = 0;
  options.approve = async () => ++requests === 1;
  const next = await runSuite(plan("reconnect"), options);
  assert.equal(next.results[0].status, "skipped");
  assert.equal(requests, 2);
  assert.equal(calls.filter((call) => call === "connect").length, 1);
});

test("permission denial stops the remaining steps", async () => {
  const { device, options, calls } = fixture();
  device.gatt.connect = () => {
    throw new DOMException("Permission revoked", "NotAllowedError");
  };
  const result = await runSuite(plan("connection", "inventory"), options);
  assert.deepEqual(
    result.results.map((r) => r.status),
    ["denied", "skipped"],
  );
  assert.ok(!calls.includes("read"));
});
