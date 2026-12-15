import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { valid } from "../src/captures.ts";

function installBluetooth() {
  const log = (entry) =>
    sessionStorage.setItem(
      "calls",
      JSON.stringify([...JSON.parse(sessionStorage.getItem("calls") || "[]"), entry]),
    );
  const uuid = (short) => `0000${short}-0000-1000-8000-00805f9b34fb`;
  const characteristic = Object.assign(new EventTarget(), {
    uuid: uuid("2a19"),
    properties: { read: true, notify: true },
    getDescriptors: async () => [],
    readValue: async () => {
      log("read");
      return new DataView(Uint8Array.of(55).buffer);
    },
    startNotifications: async () => log("subscribe"),
    stopNotifications: async () => log("unsubscribe"),
  });
  const service = { uuid: uuid("180f"), getCharacteristics: async () => [characteristic] };
  characteristic.service = service;
  const gatt = {
    connected: false,
    async connect() {
      log("connect");
      this.connected = true;
      return this;
    },
    disconnect() {
      log("disconnect");
      this.connected = false;
    },
    getPrimaryServices: async () => [service],
  };
  const device = Object.assign(new EventTarget(), {
    id: "synthetic",
    name: "Demo battery",
    gatt,
    watchAdvertisements: async ({ signal }) => {
      log("watch");
      signal.addEventListener("abort", () => log("unwatch"));
    },
  });
  const bluetooth = Object.assign(new EventTarget(), {
    requestDevice: async () => {
      log("chooser");
      return device;
    },
    requestLEScan: async () => {
      log("scan");
      return {
        active: true,
        stop() {
          log("stop");
          this.active = false;
        },
      };
    },
  });
  window.packet = () =>
    bluetooth.dispatchEvent(
      Object.assign(new Event("advertisementreceived"), {
        device,
        rssi: -55,
        uuids: [service.uuid],
        manufacturerData: new Map([[1, new DataView(Uint8Array.of(1, 2).buffer)]]),
      }),
    );
  Object.defineProperty(navigator, "bluetooth", { value: bluetooth });
}

test("Bluetooth workbench limits acquisition to user actions and shares frozen evidence", async (t) => {
  const server = await createServer({
    base: "/fielding/",
    server: { host: "127.0.0.1", port: 5199 },
  });
  await server.listen();
  t.after(() => server.close());
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || "/usr/bin/chromium",
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 360, height: 800 } });
  const errors = [];
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  page.setDefaultTimeout(10000);
  await page.addInitScript(installBluetooth);
  await page.goto(process.env.FIELDING_TEST_URL || server.resolvedUrls.local[0]);
  const click = (selector) => page.locator(selector).click();
  const calls = () => page.evaluate(() => JSON.parse(sessionStorage.getItem("calls") || "[]"));
  await click('[href="#bluetooth"]');
  await click(".workbench");
  await page.waitForURL("**/fielding/bluetooth/");
  await page.getByText("Scan idle").waitFor();
  assert.deepEqual(await calls(), []);
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  await click("#start");
  await page.waitForFunction(() => document.querySelector("#scanState").textContent === "Scanning");
  await page.evaluate(() => window.packet());
  await page.locator("#devices summary").first().click();
  await page.getByText("Favourite", { exact: true }).filter({ visible: true }).first().click();
  await page.getByText("Remove favourite").waitFor();
  assert.deepEqual(await calls(), ["scan"]);
  await click("#inspect");
  await page.waitForURL("**/#inspector");
  assert.deepEqual(await calls(), ["scan", "chooser"]);
  await click("#watch");
  await click("#connect");
  await click('.tabs [href="#gatt"]');
  await page.locator("#gatt > details > summary").click();
  await page.locator("#gatt > details > details > summary").click();
  assert.deepEqual(await calls(), ["scan", "chooser", "watch", "connect"]);
  await page.getByRole("button", { name: "Read", exact: true }).click();
  await page.getByRole("button", { name: "Subscribe", exact: true }).click();
  await page.getByText("Unsubscribe", { exact: true }).waitFor();
  await click("#fieldingCapture summary");
  await click("#freeze");
  await page.getByText("Save reading", { exact: true }).click();
  await page.getByText("Saved on this device").waitFor();
  await click('aside [href="#lab"]');
  await click("#record");
  await click("#snapshot");
  await page.getByText("Recording · 2/200", { exact: true }).waitFor();
  await click('.fielding [href="../#captures"]');
  await page.getByText("Inspect JSON").waitFor();
  const logged = await calls();
  for (const key of [
    "scan",
    "stop",
    "watch",
    "unwatch",
    "connect",
    "disconnect",
    "read",
    "subscribe",
    "unsubscribe",
  ])
    assert.equal(logged.filter((x) => x === key).length, 1, key);
  const item = JSON.parse(await page.locator("details").last().locator("pre").textContent());
  assert.ok(valid(item));
  assert.equal(item.payload.rssiDbm, -55);
  const entries = JSON.parse(item.payload.evidence);
  assert.ok(entries.some((e) => e.operation === "readValue" && e.status === "verified"));
  assert.ok(
    entries.some((e) => e.operation === "advertisementreceived" && e.status === "observed"),
  );
  assert.equal(valid({ ...item, payload: { ...item.payload, rssiDbm: -5 } }), false);
  const databases = await page.evaluate(async () =>
    (await indexedDB.databases()).map((db) => db.name),
  );
  assert.ok(databases.includes("fielding.bluetooth") && !databases.includes("ble-lab"));
  await click('[href="#explore"]');
  await click('[href="#bluetooth"]');
  await click(".workbench");
  await page.locator("#devices summary").first().waitFor();
  assert.deepEqual(await calls(), logged);
  await click("#inspect");
  await click('.tabs [href="#diagnostics"]');
  await page.selectOption("#diagnosticTest", "connection");
  await click("#runSuite");
  await page.getByText("Confirm authorisation before running.").waitFor();
  await page.check("#authorised");
  await click("#runSuite");
  await page.getByText("Connect now").waitFor();
  assert.deepEqual(await calls(), [...logged, "chooser"]);
  await click("#cancelRun");
  await page.getByText("Run stopped", { exact: true }).waitFor();
  await page.waitForFunction(() => !document.querySelector("#runOptions").inert);
  assert.equal(await page.isChecked("#authorised"), false);
  await page.check("#authorised");
  await click("#runSuite");
  await click("#proceed");
  await page.getByText("Run complete", { exact: true }).waitFor();
  await page.getByText("Report saved to this profile.").waitFor();
  assert.deepEqual(await calls(), [...logged, "chooser", "connect", "disconnect"]);
  await page.reload();
  await page.waitForSelector('#device option[value="synthetic"]', { state: "attached" });
  await page.selectOption("#device", "synthetic");
  await page.waitForFunction(() => document.querySelector("#sessionPick").options.length === 2);
  assert.deepEqual(errors, []);
});
