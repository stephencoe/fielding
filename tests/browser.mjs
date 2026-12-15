import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { snapshot, valid } from "../src/captures.ts";
import { labs } from "../src/core.ts";

afterEach((t) => {
  if (process.env.CI && t.error) console.error(`::error::${String(t.error).replaceAll("\n", " ")}`);
});

test("unique registration and drivers", async () => {
  assert.equal(new Set(labs.map((l) => l.id)).size, 3);
  for (const l of labs) {
    assert.ok(l.schema && l.permission && l.required.length);
    assert.equal(typeof (await l.load()).start, "function");
  }
});
test("mobile navigation, consent and cleanup", async (t) => {
  const server = await createServer({
    base: "/fielding/",
    server: { host: "127.0.0.1", port: 5198 },
  });
  await server.listen();
  t.after(() => server.close());
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || "/usr/bin/chromium",
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 360, height: 800 } });
  page.setDefaultTimeout(10000);
  await page.addInitScript(() => {
    window.calls = [];
    Object.defineProperty(navigator, "geolocation", {
      value: {
        watchPosition(fn) {
          window.calls.push("watch");
          fn({ coords: { latitude: 1, longitude: 2, accuracy: 5, altitude: null } });
          return 7;
        },
        clearWatch(id) {
          window.calls.push(id);
        },
      },
    });
    Object.defineProperty(navigator, "bluetooth", {
      value: { requestDevice: async () => ({ name: "Synthetic beacon" }) },
    });
    navigator.mediaDevices.getUserMedia = () =>
      new Promise((resolve) => {
        window.grant = () =>
          resolve({ getTracks: () => [{ stop: () => window.calls.push("released") }] });
      });
  });
  await page.goto(server.resolvedUrls.local[0]);
  const click = (name) => page.getByText(name, { exact: true }).first().click();
  const open = (id) => page.locator(`a[href="#${id}"]`).click();
  const calls = () => page.evaluate(() => window.calls);
  await open("geo");
  assert.deepEqual(await calls(), []);
  await click("Start");
  await page.getByText(/Altitude unknown/).waitFor();
  await click("Explore");
  await page.locator(".grid").waitFor();
  assert.deepEqual(await calls(), ["watch", 7]);
  await open("audio");
  await click("Start");
  await page.waitForFunction(() => !!window.grant);
  await click("Explore");
  await page.locator(".grid").waitFor();
  await page.evaluate(() => window.grant());
  assert.deepEqual(await calls(), ["watch", 7, "released"]);
  await open("bluetooth");
  await click("Start");
  await page.getByText(/Selected · Synthetic/).waitFor();
  await page.getByLabel("Capture name").fill("<b>Field trial</b>");
  await page.getByLabel("Tags").fill("garden");
  await page.getByLabel("Session name").fill("Walk");
  await click("Save reading");
  await page.getByText("Saved on this device").waitFor();
  await click("Capabilities");
  await page.getByText("Device selected").waitFor();
  await click("Captures");
  await page.getByText("<b>Field trial</b>", { exact: true }).waitFor();
  await page.reload();
  await page.getByText("<b>Field trial</b>", { exact: true }).waitFor();
  assert.equal(await page.locator("section b").count(), 0);
  const search = page.getByLabel("Search captures");
  await search.fill("absent");
  await page.getByText("No matches").waitFor();
  await search.fill("garden");
  await click("Inspect JSON");
  const raw = await page.locator("pre").innerText();
  assert.equal(JSON.parse(raw).payload.name, "Synthetic beacon");
  page.on("dialog", (d) => d.accept());
  const session = page.getByLabel("Filter by session");
  await session.selectOption(JSON.parse(raw).session);
  await page.getByText("Replay saved readings").waitFor();
  assert.match(await page.locator(".replay pre").innerText(), /Synthetic beacon/);
  const [download] = await Promise.all([page.waitForEvent("download"), click("Export CSV (1)")]);
  assert.equal(download.suggestedFilename(), "fielding.csv");
  await click("Explore");
  await open("geo");
  await click("Start");
  await page.getByLabel("Save to session").selectOption(JSON.parse(raw).session);
  await click("Save reading");
  await page.getByText("Saved on this device").waitFor();
  await click("Captures");
  await session.selectOption(JSON.parse(raw).session);
  const slider = page.getByLabel("Replay position");
  await slider.press("End");
  await page.getByText(/2 \/ 2 · Geo/).waitFor();
  assert.match(await page.locator(".replay pre").innerText(), /latitude/);
  await page
    .locator("section")
    .filter({ hasText: "latitude" })
    .getByText("Delete", { exact: true })
    .click();
  await page.getByText("Export CSV (1)").waitFor();
  await click("Delete");
  await page.getByText("No saved observations").waitFor();
  const upload = () =>
    page.locator('input[type="file"]').setInputFiles({
      name: "capture.json",
      mimeType: "application/json",
      buffer: Buffer.from(raw),
    });
  await upload();
  await page.getByText("Imported", { exact: true }).waitFor();
  await upload();
  await page.getByText(/Import failed/).waitFor();
  assert.equal(await page.locator("section").count(), 1);
  const profile = {
    id: "synthetic",
    label: "Test reader",
    notes: "",
    room: "Lab",
    state: "ignored",
    lastSeen: 1700000000000,
    identity: [],
  };
  const catalogue = (devices) =>
    page.locator('input[type="file"]').setInputFiles({
      name: "catalogue.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ version: 4, devices })),
    });
  await catalogue([profile]);
  await page.getByRole("heading", { name: "Test reader" }).waitFor();
  await click("Inspect original record");
  await page
    .getByText(/"state": "ignored"/)
    .first()
    .waitFor();
  await catalogue([{ ...profile, id: "another", label: "Rollback example" }, profile]);
  await page.getByText(/Import failed/).waitFor();
  await page.reload();
  await page.getByText("Export CSV (2)").waitFor();
  assert.equal(await page.getByText("Rollback example").count(), 0);
  assert.deepEqual(await calls(), []);

  await click("Capabilities");
  await page.locator(".row").first().waitFor();
  assert.equal(await page.locator(".row").count(), 12);
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
});
test("capture schemas reject invalid or extra data", () => {
  const session = crypto.randomUUID();
  const data = {
    geo: { latitude: 12, longitude: 20, accuracyM: 1, altitudeM: null },
    audio: { dBFS: -23, dominantHz: 375, sampleRateHz: 48000, fftSize: 4096 },
    bluetooth: { name: "Test" },
  };
  for (const lab of labs) {
    const item = snapshot(lab, session, data[lab.id]);
    assert.ok(valid(item));
    for (const invalid of [
      { version: 3 },
      { timestamp: "bad" },
      { session: "bad" },
      { payload: {} },
      { extra: 1 },
      { payload: { ...item.payload, raw: [] } },
    ])
      assert.equal(valid({ ...item, ...invalid }), false);
  }
  assert.equal(
    valid(
      snapshot(
        labs.find((l) => l.id === "geo"),
        session,
        { ...data.geo, latitude: 91 },
      ),
    ),
    false,
  );
});
