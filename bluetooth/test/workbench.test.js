import assert from "node:assert/strict";
import test from "node:test";
import { changes } from "../js/dashboard.js";
import { call, capabilities, failure, Link, Scanner } from "../js/scanner.js";
import { interpret, profile, Recorder } from "../js/session.js";

test("upgrade labelled legacy rows without merging similar devices", () => {
  const a = profile({ id: "one", label: "Sensor", firstSeen: 1 });
  assert.deepEqual(a.fingerprints, []);
  assert.equal(a.room, "");
  const b = profile(a, {}, { lastSeen: 42, uuids: ["a"], manufacturerData: { 6: "01" } });
  assert.equal(b.firstSeen, 1);
  assert.deepEqual(b.uuids, ["a"]);
  assert.equal(profile({}, { id: "two", label: a.label }).id, "two");
  assert.throws(() => profile({}, { id: "x", label: " " }));
});
test("endian, sign and missing fields", () => {
  assert.equal(interpret("ff 00").int8, -1);
  assert.equal(interpret("ff 00").uint16, 255);
  assert.equal(interpret("ff 00", false).int16, -256);
  assert.equal(interpret("41").ascii, "A");
  assert.equal(interpret("00").binary, "00000000");
  assert.deepEqual(changes({ a: "00 10" }, { a: "00" })[0].changedOffsets, [1]);
  assert.equal(changes({}, { a: "" })[0].before, null);
});
test("bounded snapshots, markers, replay and invalid imports", () => {
  const r = new Recorder(),
    v = { a: "00" };
  r.start(v);
  r.add("marker", v, "press");
  v.a = "00 ff";
  for (let i = 0; i < 250; i++) r.add("notification", v);
  assert.equal(r.events.length, 200);
  assert.equal(r.active, false);
  const copy = new Recorder();
  copy.load(JSON.parse(JSON.stringify(r.export())));
  assert.deepEqual(copy.replay(2).diff[0].changedOffsets, [1]);
  assert.ok(copy.replay(2).hypothesis);
  assert.throws(() => copy.load({ version: 3, events: r.events }));
  assert.throws(() => copy.load({ version: 1, events: [...r.events, ...r.events] }));
});
test("capabilities and error categories are independent", () => {
  for (const method of ["requestDevice", "getDevices", "requestLEScan", "getAvailability"]) {
    const result = capabilities({ [method]() {} }, {});
    for (const key of ["requestDevice", "getDevices", "requestLEScan", "getAvailability"])
      assert.equal(result[key], method === key);
  }
  assert.ok(capabilities({}, { watchAdvertisements() {} }).watchAdvertisements);
  assert.throws(
    () => call({}, "connect"),
    (e) => failure(e).startsWith("API absent"),
  );
  assert.equal(
    new Set(
      ["NotAllowedError", "NotSupportedError", "NetworkError"].map((name) => failure({ name })),
    ).size,
    3,
  );
});
test("late scan grant stopped after cancellation", async () => {
  const bt = new EventTarget();
  let grant,
    stopped = false;
  bt.requestLEScan = () => new Promise((resolve) => (grant = resolve));
  const s = new Scanner(() => assert.fail(), bt);
  const task = s.start();
  s.stop();
  grant({
    stop() {
      stopped = true;
    },
  });
  assert.equal(await task, false);
  assert.ok(stopped);
  bt.dispatchEvent(new Event("advertisementreceived"));
});
test("remote disconnect aborts watch, removes listeners and subscriptions once", async () => {
  const d = new EventTarget(),
    c = new EventTarget();
  let closed = 0,
    stopped = 0,
    received = 0,
    signal;
  d.watchAdvertisements = (opts) => (signal = opts.signal);
  c.startNotifications = () => {};
  c.stopNotifications = () => stopped++;
  const l = new Link(d, () => closed++);
  await l.watch(() => received++);
  await l.toggle(c, () => received++);
  c.dispatchEvent(new Event("characteristicvaluechanged"));
  await l.toggle(c);
  await l.toggle(c, () => received++);
  d.dispatchEvent(new Event("gattserverdisconnected"));
  l.close();
  d.dispatchEvent(new Event("advertisementreceived"));
  c.dispatchEvent(new Event("characteristicvaluechanged"));
  assert.equal(received, 1);
  assert.equal(stopped, 2);
  assert.equal(closed, 1);
  assert.ok(signal.aborted);
});
test("serial operations time out and disconnect", async () => {
  const d = new EventTarget();
  d.gatt = {
    connected: true,
    disconnect() {
      this.connected = false;
    },
  };
  const l = new Link(d, () => {}, 15);
  const task = l.run({ readValue: () => new Promise(() => {}) }, "readValue");
  await assert.rejects(l.run({}, "other"), /busy/);
  await assert.rejects(task, /timed out/);
  assert.equal(d.gatt.connected, false);
});
test("scan works without chooser and removes listener on stop", async () => {
  const bt = new EventTarget();
  let hits = 0,
    stops = 0;
  bt.requestLEScan = () => ({
    stop() {
      stops++;
    },
  });
  const s = new Scanner(() => hits++, bt);
  await s.start();
  bt.dispatchEvent(new Event("advertisementreceived"));
  s.stop();
  bt.dispatchEvent(new Event("advertisementreceived"));
  assert.deepEqual([hits, stops], [1, 1]);
});
test("watch works without scanning or GATT and can stop independently", async () => {
  const d = new EventTarget();
  let hits = 0;
  d.watchAdvertisements = () => {};
  const l = new Link(d, () => {});
  await l.watch(() => hits++);
  d.dispatchEvent(new Event("advertisementreceived"));
  l.unwatch();
  d.dispatchEvent(new Event("advertisementreceived"));
  assert.equal(hits, 1);
  assert.equal(l.abort.signal.aborted, false);
});
test("missing descriptor enumeration leaves characteristic reads usable", async () => {
  const l = new Link(new EventTarget(), () => {});
  const c = { readValue: () => 42 };
  await assert.rejects(l.run(c, "getDescriptors"), { name: "Absent" });
  assert.equal(await l.run(c, "readValue"), 42);
});
