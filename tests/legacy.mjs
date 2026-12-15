import assert from "node:assert/strict";
import { test } from "node:test";
import { valid } from "../src/captures.ts";
import { legacy } from "../src/legacy.ts";

const survey = {
  name: "Synthetic",
  notes: "",
  timestamp: 1700000000000,
  bearing: 359,
  dispersion: null,
  count: 1,
  position: { latitude: 0, longitude: 1, accuracy: 4, timestamp: 1699999999000 },
  reference: "unknown",
  source: "mock",
  confidence: "test",
};
const data = { schema: "geo-lab/v1", surveys: [survey], samples: [{ ignored: true }] };
test("survey import keeps bearing, reference and acquisition time, excluding sensor log", async () => {
  const { items } = await legacy(data);
  assert.equal(items.length, 1);
  const [item] = items;
  assert.ok(valid(JSON.parse(JSON.stringify(item))));
  assert.equal(item.timestamp, new Date(survey.timestamp).toISOString());
  assert.deepEqual(JSON.parse(item.payload.original), survey);
  assert.equal(item.payload.bearingDegrees, 359);
  assert.equal(item.id, (await legacy(data)).items[0].id);
  assert.equal(valid({ ...item, payload: { ...item.payload, reference: "true" } }), false);
});
test("reject unexpected formats, invalid coordinates, partial batches and malformed profiles", async () => {
  for (const bad of [
    { schema: "geo-lab/v2" },
    { surveys: [survey, { ...survey, bearing: 360 }] },
    { surveys: [{ ...survey, position: { ...survey.position, latitude: 91 } }] },
  ]) {
    await assert.rejects(legacy({ ...data, ...bad }));
  }
  await assert.rejects(legacy({ version: 4, devices: [{ id: "mock" }] }));
});
