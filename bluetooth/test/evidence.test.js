import assert from "node:assert/strict";
import test from "node:test";
import {
  aggregate,
  audit,
  benchmark,
  compareRows,
  decodeValue,
  evidence,
  flags,
  instance,
  properties,
  summary,
} from "../js/evidence.js";
import { track } from "../js/matrix.js";
import { Link } from "../js/scanner.js";
import { profile } from "../js/session.js";

const event = (status, extra) => evidence("fixture", "Read", `${status}`, "readValue", extra);
test("access errors describe the operation, never absence of a service", () => {
  for (const [name, status] of Object.entries({
    SecurityError: "denied",
    NotAllowedError: "denied",
    Absent: "unsupported",
    NotSupportedError: "unsupported",
    AbortError: "unknown",
    NotFoundError: "unknown",
    NetworkError: "failed",
  })) {
    const e = event("verified", { error: new DOMException("fixture", name) });
    assert.equal(e.status, status);
    assert.deepEqual(e.error, { name, message: "fixture" });
  }
  const history = aggregate([event("declared"), event("verified", { raw: "00" }), event("failed")]);
  assert.deepEqual(
    history.get("Read").map((e) => e.status),
    ["declared", "verified", "failed"],
  );
});
test("all nine property flags retain false and unknown independently", () => {
  assert.deepEqual(flags, [
    "broadcast",
    "read",
    "write",
    "writeWithoutResponse",
    "notify",
    "indicate",
    "authenticatedSignedWrites",
    "reliableWrite",
    "writableAuxiliaries",
  ]);
  for (const flag of flags) {
    assert.equal(properties({ [flag]: true })[flag], true);
    assert.equal(properties({ [flag]: false })[flag], false);
    assert.equal(properties({})[flag], null);
  }
  const result = audit([
    event("declared", { decoded: properties({ write: true }) }),
    event("denied"),
  ]);
  assert.deepEqual(result.writable, ["Read"]);
  assert.deepEqual(result.exposed, []);
  assert.equal(result.pairingPrompt, "Unknown");
});
test("stable UUID keys and missing versus empty and zero in comparisons", () => {
  const list = [{ uuid: "x" }, { uuid: "y" }, { uuid: "x" }];
  assert.equal(instance(list, 1), instance([list[1]], 0));
  assert.notEqual(instance(list, 0), instance(list, 2));
  const a = event("observed", { raw: "" }),
    b = event("observed", { raw: "00" });
  assert.equal(compareRows([a], [])[0].change, "unknown");
  assert.equal(compareRows([a], [b])[0].change, "changed");
  assert.equal(compareRows([b], [{ ...b, time: 1, device: "other" }])[0].change, "same");
});
test("standard values and proprietary bytes survive without invented units", () => {
  assert.equal(decodeValue("2a19", "00").value, "0 %");
  assert.equal(decodeValue("2a19", "ff").value, null);
  assert.equal(decodeValue("2a6e", "9c ff").value, "-1 °C");
  assert.equal(decodeValue("00002a26-0000-1000-8000-00805f9b34fb", "41").value, "A");
  assert.equal(decodeValue("custom", "00 ff").hex, "00 ff");
  assert.equal(decodeValue("custom", "00 ff").value, null);
});
test("v2 profiles migrate and later observations preserve snapshots", () => {
  const p = profile({ label: "test", id: "x", notes: "legacy", uuids: ["u"] });
  assert.deepEqual(p.snapshots, []);
  p.snapshots.push({ events: [event("verified")] });
  const next = profile(p, {}, { lastSeen: 23, uuids: ["a"] });
  assert.deepEqual(next.snapshots, p.snapshots);
  assert.deepEqual(next.uuids, ["u", "a"]);
});
test("operation wrapper returns original results and rethrows errors", async () => {
  assert.equal(await track("mock", "read", "readValue", async () => 0), 0);
  await assert.rejects(
    track("mock", "read", "readValue", () => {
      throw Error("disconnected");
    }),
    /disconnected/,
  );
});
test("benchmark capped at three and stops on first error", async () => {
  assert.deepEqual(summary([7, 0, 2, 4]), {
    samples: 4,
    medianMs: 3,
    minMs: 0,
    maxMs: 7,
    errors: 0,
  });
  const signal = new AbortController().signal;
  assert.equal((await benchmark(async () => {}, signal, 1)).samples, 3);
  let n = 0;
  const r = await benchmark(
    async () => {
      if (++n === 2) throw Error("failed");
    },
    signal,
    1,
  );
  assert.equal(n, 2);
  assert.equal(r.samples, 1);
  assert.equal(r.errors, 1);
});
test("disconnect during benchmark cancels outstanding read and cleans up exactly once", async () => {
  const d = new EventTarget();
  let closed = 0;
  const l = new Link(d, () => closed++);
  const pending = benchmark(
    () => l.run({ readValue: () => new Promise(() => {}) }, "readValue"),
    l.abort.signal,
    1,
  );
  d.dispatchEvent(new Event("gattserverdisconnected"));
  const r = await pending;
  l.close();
  assert.equal(r.samples, 0);
  assert.equal(r.errors, 0);
  assert.equal(closed, 1);
  assert.equal(l.busy, false);
});
