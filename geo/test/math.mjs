import assert from "node:assert/strict";
import test from "node:test";
import {
  aggregate,
  bundle,
  circular,
  destination,
  heading,
  incidence,
  parse,
  sun,
} from "../math.ts";

test("circular statistics wrap and reject ambiguous means", () => {
  const a = circular([359, 1]);
  assert.ok(Math.abs(a.mean) < 1e-6);
  assert.ok(Math.abs(a.dispersion - 1) < 0.01);
  assert.equal(circular([0, 180]).mean, null);
  assert.equal(circular([]).dispersion, null);
});
test("null heading stays absent, screen rotation is applied", () => {
  assert.equal(heading(null, 90), null);
  assert.equal(heading(0, 90), 90);
  assert.equal(heading(10, 0), 350);
  assert.equal(heading(null, 270, 100), 10);
});
test("coordinate offsets and inverse variance aggregation cross the date line", () => {
  const a = { latitude: 0, longitude: 179.999, accuracy: 2, timestamp: 0 };
  const b = { ...a, ...destination(a, 90, 500), accuracy: 4 };
  assert.ok(b.longitude < -179.99);
  const v = aggregate([a, b]);
  assert.equal(v.best, a);
  assert.ok(Math.abs(v.longitude - 179.999899) < 0.00001);
  assert.ok(Math.abs(v.spread - 291.55) < 0.1);
  assert.equal(aggregate([]), null);
});
test("NREL SPA reference example, 2003-10-17 12:30:30 MST", () => {
  const s = sun({ latitude: 39.742476, longitude: -105.1786 }, Date.parse("2003-10-17T19:30:30Z"));
  assert.ok(Math.abs(s.azimuth - 194.34) < 0.5);
  assert.ok(Math.abs(s.elevation - 39.89) < 0.5);
  assert.ok(Math.abs(incidence(s, s.azimuth) - s.elevation) < 0.001);
});
test("versioned survey roundtrip preserves nulls and validates bounds", () => {
  const f = {
    name: "Front",
    notes: "",
    confidence: "Limited samples",
    count: 1,
    position: null,
    timestamp: 1,
    source: "Relative orientation",
    reference: "Unknown",
    bearing: 10,
    dispersion: null,
  };
  const v = bundle([f]);
  assert.equal(v.units.bearing, "°");
  assert.deepEqual(parse(JSON.stringify(v)), [f]);
  assert.throws(() => parse("{}"));
  assert.throws(() => parse(JSON.stringify(bundle([{ ...f, bearing: 360 }]))));
});
