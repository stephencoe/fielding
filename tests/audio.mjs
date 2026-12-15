import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { dominant, rms, validAnalysis } from "../src/labs/audio/dsp.ts";

test("Audio Lab thresholds, silence, full-scale sine and dominant bin", () => {
  const samples = new Float32Array(4096);
  assert.equal(rms(samples), -160);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.sin((2 * Math.PI * i) / 128);
  assert.ok(Math.abs(rms(samples) + 3.0103) < 0.001);
  const bins = new Float32Array(2048).fill(-Infinity);
  bins[0] = 0;
  bins[1] = -3;
  bins[32] = -85;
  assert.equal(dominant(bins, 48000, 4096), null);
  bins[32] = -12;
  assert.equal(dominant(bins, 48000, 4096), 375);
  const p = { fftSize: 4096, sampleRateHz: 48000, dBFS: -3, dominantHz: null };
  assert.ok(validAnalysis(p));
  for (const extra of [{ samples: [] }, { dominantHz: 24000 }, { fftSize: 0 }, { dBFS: Infinity }])
    assert.equal(validAnalysis({ ...p, ...extra }), false);
});

test("audio instruments analyse synthetic sound and release both contexts", async (t) => {
  const server = await createServer({
    base: "/fielding/",
    server: { host: "127.0.0.1", port: 5202 },
  });
  await server.listen();
  t.after(() => server.close());
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || "/usr/bin/chromium",
    args: ["--mute-audio"],
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 360, height: 800 } });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    const Native = window.AudioContext;
    window.contexts = [];
    window.AudioContext = class extends Native {
      constructor() {
        super({ sampleRate: 48000 });
        window.contexts.push(this);
      }
    };
    window.requests = 0;
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      window.requests++;
      if (!Object.values(constraints.audio).every((v) => v === false))
        throw Error("Unexpected processing");
      const input = window.contexts.at(-1);
      const dest = input.createMediaStreamDestination();
      const osc = input.createOscillator();
      osc.frequency.value = 375;
      const gain = input.createGain();
      gain.gain.value = 0.5;
      osc.connect(gain).connect(dest);
      osc.start();
      window.track = dest.stream.getAudioTracks()[0];
      return dest.stream;
    };
  });
  await page.goto(`${process.env.FIELDING_TEST_URL || server.resolvedUrls.local[0]}#audio`);
  const click = (label) => page.getByText(label, { exact: true }).click();
  await click("Tone generator");
  await click("Play tone");
  await page.getByText(/Playing · 440/).waitFor();
  await page.locator("#hz").fill("880");
  await page.selectOption("#shape", "triangle");
  await page.getByText(/880 Hz · triangle/).waitFor();
  assert.equal(await page.evaluate(() => window.requests), 0);
  await click("Stop all");
  await page.waitForFunction(() => window.contexts.every((c) => c.state === "closed"));
  await click("Start");
  await page.waitForFunction(() =>
    /(-9\.\d) dBFS · 375 Hz/.test(document.querySelector("output").textContent),
  );
  await page.selectOption("#band", "2000");
  await page.getByText(/2000 Hz · 48000/).waitFor();
  await page.waitForFunction(() =>
    Array.from(document.querySelectorAll("canvas")).every((c) =>
      c
        .getContext("2d")
        .getImageData(0, 0, c.width, c.height)
        .data.some((v) => v),
    ),
  );
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  await click("Save reading");
  await page.getByText("Saved on this device").waitFor();
  await click("Play tone");
  await page.getByText(/Playing · 880/).waitFor();
  await click("Captures");
  await page.waitForFunction(
    () => window.track.readyState === "ended" && window.contexts.every((c) => c.state === "closed"),
  );
  await click("Inspect JSON");
  const item = JSON.parse(await page.locator("pre").innerText());
  assert.equal(item.schema, "analysis/1");
  assert.equal(item.payload.dominantHz, 375);
  assert.ok(validAnalysis(item.payload));
  assert.deepEqual(errors, []);
});
