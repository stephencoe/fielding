import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { catalogueRow, describeDevice, route, signalText } from "../js/ui.js";

test("navigation maps all inspector panels to a single device scope", () => {
  for (const panel of ["inspector", "profile", "gatt", "signal", "diagnostics"]) {
    assert.deepEqual(route(`#${panel}`), {
      view: "inspector",
      panel,
      scope: "Device",
    });
  }
  assert.equal(route("#browser").scope, "Browser");
  assert.equal(route("#audit").scope, "Audit");
  assert.equal(route("#experiments").view, "lab");
  assert.equal(route("#matrix").view, "inspector");
  assert.equal(route("#unknown").view, "devices");
});
test("catalogue retains observed zero values and exposes saved devices without creating readings", () => {
  const profile = {
    label: "Example",
    room: "Office",
    lastSeen: 42,
    uuids: ["1234"],
  };
  const saved = catalogueRow("fixture", null, profile);
  assert.equal(saved.count, 0);
  assert.equal(saved.lastSeen, 42);
  assert.equal(signalText(saved), "No RSSI");
  assert.match(describeDevice(saved, profile), /Office · Saved/);
  const observed = { id: "fixture", rssi: 0, count: 1 };
  assert.equal(catalogueRow("fixture", observed, profile), observed);
  assert.equal(signalText(observed), "0 dBm");
  assert.match(describeDevice(observed, profile, { gatt: { connected: true } }), /Connected/);
});
test("workspace controls are unique and mounted for all modules", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(ids.length, new Set(ids).size);
  for (const file of ["app", "matrix", "ui", "diagnostics", "suite-ui"]) {
    const source = readFileSync(new URL(`../js/${file}.js`, import.meta.url), "utf8");
    for (const [, key] of source.matchAll(/(?:\$|getElementById)\(["']([^"']+)["']\)/g))
      assert.ok(ids.includes(key), `${file} needs ${key}`);
  }
  for (const view of ["devices", "inspector", "audit", "lab", "browser"]) {
    assert.ok(html.includes(`data-view="${view}"`));
    assert.ok(html.includes(`href="#${view}"`));
  }
});
