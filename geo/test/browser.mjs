import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { parse } from "../math.ts";

test("mobile sensor, survey, terrain and inspector workflow", async (t) => {
  const server = await createServer({
    base: "/fielding/",
    server: { host: "127.0.0.1", port: 5201 },
  });
  await server.listen();
  t.after(() => server.close());
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || "/usr/bin/chromium",
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 360, height: 800 }, isMobile: true });
  page.setDefaultTimeout(10000);
  const errors = [],
    requests = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("https://api.open-meteo.com/**", (route) => {
    requests.push(route.request().url());
    return route.fulfill({ json: { elevation: Array.from({ length: 17 }, (_, i) => i) } });
  });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "geolocation", {
      value: {
        watchPosition(success, _, options) {
          if (!options.enableHighAccuracy) throw Error("High accuracy required");
          if (!window.oldFix) window.oldFix = success;
          else
            window.oldFix({
              timestamp: Date.now(),
              coords: { latitude: 42, longitude: 42, accuracy: 100 },
            });
          setTimeout(
            () =>
              success({
                timestamp: Date.now(),
                coords: {
                  latitude: 0,
                  longitude: 0,
                  accuracy: 3,
                  altitude: null,
                  altitudeAccuracy: null,
                  speed: null,
                  heading: null,
                },
              }),
            10,
          );
          return 1;
        },
        clearWatch() {
          window.cleared = true;
        },
      },
    });
    window.emitHeading = (alpha) =>
      window.dispatchEvent(
        new DeviceOrientationEvent("deviceorientationabsolute", {
          alpha,
          beta: 0,
          gamma: 0,
          absolute: true,
        }),
      );
  });
  await page.goto(`${process.env.FIELDING_TEST_URL || server.resolvedUrls.local[0]}geo/`);
  const navigate = async (name) => {
    await page.click(`nav a[href="#${name}"]`);
    await page.waitForSelector(`#${name}`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360);
  };
  await page.click("#enable");
  await page.waitForSelector('#coords:has-text("0.000000")');
  await page.evaluate(() => window.emitHeading(null));
  assert.match(await page.innerText("#summary"), /—/);
  await page.click("#sample");
  await page.waitForSelector('#stats:has-text("Weighted estimate")');
  assert.doesNotMatch(await page.innerText("#stats"), /42.000000/);
  await page.click("#sample");
  await navigate("compass");
  await page.evaluate(() => {
    for (let i = 0; i < 10; i++) window.emitHeading(270);
  });
  await page.waitForSelector('#bearing:has-text("90.0")');
  await navigate("survey");
  await page.click("#save");
  await page.getByText("Add to Captures").click();
  await page.getByText("Saved to Fielding Captures").waitFor();
  await page.waitForSelector('#list:has-text("Front")');
  const download = page.waitForEvent("download");
  await page.click("#json");
  const path = await (await download).path();
  const [f] = parse(await readFile(path, "utf8"));
  assert.equal(f.position.altitude, null);
  assert.equal(f.bearing, 90);
  await page.reload();
  await page.click('#list button:has-text("Delete")');
  await page.setInputFiles("#file", path);
  await page.waitForSelector('#list:has-text("Front")');
  await navigate("environment");
  await page.fill("#lat", "0");
  await page.fill("#lon", "0");
  await page.waitForSelector('#solar:has-text("Incidence")');
  assert.equal(await page.locator('[aria-label="Seasonal elevation"]').count(), 4);
  await page.click("#lookup");
  assert.equal(requests.length, 0);
  await page.check("#consent");
  await page.selectOption("#radius", "100");
  await page.click("#lookup");
  await page.waitForSelector('#terrain:has-text("NW")');
  assert.equal(requests.length, 1);
  await navigate("inspector");
  await page.click("#pause");
  await page.click("#pause");
  await navigate("overview");
  await page.click("#enable");
  await page.waitForSelector('#coords:has-text("0.000000")');
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  assert.equal(await page.evaluate(() => window.cleared), true);
  assert.equal(await page.innerText("#activity"), "Idle");
  await page.click('[href="../#captures"]');
  await page.getByText("Front", { exact: true }).waitFor();
  assert.deepEqual(errors, []);
});
