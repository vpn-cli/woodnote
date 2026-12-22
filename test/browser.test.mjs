// Runs the built package in real Chrome: every sound is rendered offline and measured, and a real
// click on the page is checked to wake the audio engine.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { serve } from "../scripts/serve.mjs";

let server;
let browser;
let page;
const errors = [];

before(async () => {
  server = await serve(0);
  browser = await chromium.launch({
    channel: "chrome",
    // Lets audio start without a gesture, so the click test shows the listeners built the engine,
    // not whether headless Chrome counted the click as a gesture.
    args: ["--autoplay-policy=no-user-gesture-required"],
  });
  page = await browser.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/test/page.html`);
  await page.waitForFunction(() => "woodnote" in window);
});

after(async () => {
  await browser?.close();
  server?.close();
});

test("every sound makes sound, stays under full scale and has no broken samples", async () => {
  const levels = await page.evaluate(async () => {
    const { SOUND_NAMES, renderSound } = window.woodnote;
    const out = {};
    for (const name of SOUND_NAMES) {
      const buffer = await renderSound(name, { step: 3, x: 0.2 }, 3);
      let peak = 0;
      let broken = 0;
      for (let c = 0; c < buffer.numberOfChannels; c++) {
        for (const sample of buffer.getChannelData(c)) {
          if (!Number.isFinite(sample)) broken++;
          else peak = Math.max(peak, Math.abs(sample));
        }
      }
      out[name] = { peak, broken };
    }
    return out;
  });
  for (const [name, { peak, broken }] of Object.entries(levels)) {
    assert.equal(broken, 0, `${name} has broken samples`);
    assert.ok(peak > 0.005, `${name} is silent (peak ${peak})`);
    assert.ok(peak < 1, `${name} clips (peak ${peak})`);
  }
});

test("volume scales what is rendered", async () => {
  const [full, half] = await page.evaluate(async () => {
    const { renderSound, configureSound } = window.woodnote;
    const peakOf = async () => {
      const buffer = await renderSound("notice");
      return buffer.getChannelData(0).reduce((peak, sample) => Math.max(peak, Math.abs(sample)), 0);
    };
    configureSound({ volume: 1 });
    const full = await peakOf();
    configureSound({ volume: 0.5 });
    const half = await peakOf();
    configureSound({ volume: 1 });
    return [full, half];
  });
  // Each render has its own small drift, so the ratio is close to a half rather than exact.
  assert.ok(half / full > 0.4 && half / full < 0.6, `ratio ${half / full}`);
});

test("a click on a button wakes the engine through attachSounds", async () => {
  assert.equal(await page.evaluate(() => window.woodnote.isSoundLive()), false);
  await page.click("#press");
  await page.waitForFunction(() => window.woodnote.isSoundLive(), null, { timeout: 3000 });
});

test("the page threw no errors", () => {
  assert.deepEqual(errors, []);
});
