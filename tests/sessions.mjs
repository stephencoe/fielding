import assert from "node:assert/strict";
import { test } from "node:test";
import { migrate, snapshot, valid } from "../src/captures.ts";
import { labs } from "../src/core.ts";
import { csv } from "../src/sessions.ts";

test("v1 upgrade retains IDs, time, provenance and data without modifying original", () => {
  const { sessionName, ...old } = snapshot(labs[1], crypto.randomUUID(), { dBFS: -42 });
  old.version = 1;
  old.schema = "level/1";
  old.provenance = "Web Audio RMS";
  assert.deepEqual(migrate(old), { ...old, version: 2, sessionName });
  assert.ok(valid(migrate(old)));
  assert.equal(old.version, 1);
  assert.equal(valid(migrate({ ...old, unexpected: true })), false);
});
test("CSV distinguishes columns, quotes notes and protects spreadsheet users", () => {
  const item = snapshot(labs[0], crypto.randomUUID(), { name: " =A1" });
  item.notes = 'a,"b"\nc';
  const text = csv([
    item,
    snapshot(labs[1], item.session, {
      dBFS: -12,
      dominantHz: null,
      sampleRateHz: 48000,
      fftSize: 4096,
    }),
  ]);
  assert.ok(text.includes('"payload.name"'));
  assert.ok(text.includes('"a,""b""\nc"'));
  assert.ok(text.includes('"\' =A1"'));
  assert.ok(text.includes('"-12"'));
});
