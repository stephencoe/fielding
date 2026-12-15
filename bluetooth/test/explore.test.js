import assert from "node:assert/strict";
import test from "node:test";
import { decodeValue } from "../js/evidence.js";
import {
  age,
  chooserOptions,
  connectionPath,
  copyText,
  identityObservation,
  matchesKind,
} from "../js/explore.js";
import { profile } from "../js/session.js";

test("legacy labels stay provisional, ignored profiles retain evidence through restore", () => {
  const p = profile({ id: "a", label: "test", snapshots: [{ time: 1 }] });
  assert.equal(p.state, "default");
  assert.equal(p.confirmed, false);
  const fav = profile(p, { state: "favourite" });
  assert.ok(matchesKind("favourite", fav));
  const ignored = profile(fav, { state: "ignored" });
  for (const filter of ["visible", "favourite", "seen", "unidentified", "saved", "connected"])
    assert.equal(matchesKind(filter, ignored, true, true), false);
  for (const filter of ["all", "ignored"]) assert.ok(matchesKind(filter, ignored));
  const restored = profile(ignored, { state: "default" });
  assert.deepEqual(p, restored);
  assert.ok(matchesKind("unidentified", restored));
  assert.equal(matchesKind("unidentified", profile(p, { confirmed: true })), false);
});
test("copy fallback keeps exact bytes", async () => {
  let result;
  await copyText(
    "00 ff",
    {
      writeText: async () => {
        throw Error();
      },
    },
    (v) => (result = v),
  );
  assert.equal(result, "00 ff");
  assert.equal(await copyText("x", { writeText: async () => {} }, assert.fail), "Copied");
});
test("direct versus chooser path and advertised service hints", () => {
  assert.equal(connectionPath(), "chooser");
  assert.equal(connectionPath({ gatt: { connect() {} } }), "direct");
  assert.equal(connectionPath({ gatt: { connected: true } }), "connected");
  assert.deepEqual(
    chooserOptions({ advertisementFields: { name: "Fixture" }, uuids: ["abc"] }, [10]),
    { filters: [{ name: "Fixture" }], optionalServices: [10, "abc"] },
  );
});
test("manual identity markers and names do not confirm identity automatically", () => {
  const item = identityObservation("Proximity", { rssi: 0, count: 2 }, "closer");
  assert.equal(item.rssi, 0);
  assert.equal(item.provenance, "User report");
  assert.equal(decodeValue("2a00", "41").value, "A");
  assert.equal(age(500, 4500), "4s ago");
});
