import assert from "node:assert/strict";
import { test } from "node:test";
import { hex, observe } from "../js/model.js";

test("hex respects view offsets", () =>
  assert.equal(hex(new DataView(Uint8Array.of(1, 2, 3).buffer, 1, 1)), "02"));
test("RSSI aggregates repeated advertisements", () => {
  const event = { device: { id: "test" }, rssi: -80 };
  const second = observe(observe(null, event, 1), { ...event, rssi: -60 }, 2);
  assert.equal(second.average, -70);
  assert.equal(second.min, -80);
  assert.equal(second.max, -60);
  assert.equal(second.count, 2);
});
test("missing RSSI is not treated as zero", () =>
  assert.equal(observe(null, { device: { id: "test" } }).average, null));
