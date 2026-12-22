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

/** Renders every sound in every kit; per sound: peak, loudness in dBFS, and non-finite samples. */
const renderAll = () =>
  page.evaluate(async () => {
    const { KIT_NAMES, SOUND_NAMES, renderSound, configureSound } = window.woodnote;
    const out = {};
    for (const kit of KIT_NAMES) {
      configureSound({ kit });
      out[kit] = {};
      for (const name of SOUND_NAMES) {
        const buffer = await renderSound(name, { step: 3, x: 0.2 }, name === "landing" ? 8 : 3);
        let peak = 0;
        let broken = 0;
        for (let c = 0; c < buffer.numberOfChannels; c++) {
          for (const sample of buffer.getChannelData(c)) {
            if (!Number.isFinite(sample)) broken++;
            else peak = Math.max(peak, Math.abs(sample));
          }
        }
        // Loudness over the part that sounds: the samples within 40 dB of the peak.
        let sum = 0;
        let count = 0;
        for (let c = 0; c < buffer.numberOfChannels; c++) {
          for (const sample of buffer.getChannelData(c)) {
            if (Math.abs(sample) > peak / 100) {
              sum += sample * sample;
              count++;
            }
          }
        }
        out[kit][name] = { peak, broken, loudness: 10 * Math.log10(sum / Math.max(1, count)) };
      }
    }
    configureSound({ kit: "wood" });
    return out;
  });

let rendered;

test("every sound in every kit makes sound, stays under full scale and has no broken samples", async () => {
  rendered = await renderAll();
  for (const [kit, sounds] of Object.entries(rendered)) {
    for (const [name, { peak, broken }] of Object.entries(sounds)) {
      assert.equal(broken, 0, `${kit} ${name} has broken samples`);
      assert.ok(peak > 0.005, `${kit} ${name} is silent (peak ${peak})`);
      assert.ok(peak < 1, `${kit} ${name} clips (peak ${peak})`);
    }
  }
});

test("switching kits keeps a page about as loud", () => {
  const names = Object.keys(rendered.wood);
  for (const kit of Object.keys(rendered)) {
    const gaps = names.map((name) => rendered[kit][name].loudness - rendered.wood[name].loudness);
    const mean = gaps.reduce((a, b) => a + b) / gaps.length;
    assert.ok(Math.abs(mean) < 3, `${kit} is ${mean.toFixed(1)} dB from wood on average`);
    for (const [i, gap] of gaps.entries()) {
      assert.ok(Math.abs(gap) < 8, `${kit} ${names[i]} is ${gap.toFixed(1)} dB from wood`);
    }
  }
});

test("a key moves the notes that are played", async () => {
  const [inD, inA] = await page.evaluate(async () => {
    const { renderSound, configureSound } = window.woodnote;
    // The pitch of one bar, by autocorrelation over 50–150 ms, once the strike's noise and overtone have gone.
    const pitchOf = async () => {
      const buffer = await renderSound("select", { step: 0, x: 0.5 }, 0.3);
      const data = buffer.getChannelData(0);
      const rate = buffer.sampleRate;
      const start = Math.round(0.05 * rate);
      const end = Math.round(0.15 * rate);
      let best = 0;
      let bestLag = 0;
      for (let lag = Math.floor(rate / 900); lag <= Math.ceil(rate / 350); lag++) {
        let sum = 0;
        for (let i = start; i < end; i++) sum += data[i] * data[i + lag];
        if (sum > best) {
          best = sum;
          bestLag = lag;
        }
      }
      return rate / bestLag;
    };
    const inD = await pitchOf();
    configureSound({ key: "A" });
    const inA = await pitchOf();
    configureSound({ key: "D" });
    return [inD, inA];
  });
  // select's first bar is the root an octave up: D5 (587.33 Hz) in D, A4 (440 Hz) in A.
  assert.ok(Math.abs(inD - 587.33) < 15, `D: ${inD} Hz`);
  assert.ok(Math.abs(inA - 440) < 15, `A: ${inA} Hz`);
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

test("changing kit while the engine is live rebuilds it and keeps playing", async () => {
  const live = await page.evaluate(async () => {
    const { configureSound, playSound, isSoundLive } = window.woodnote;
    for (const kit of ["glass", "felt", "chip", "wood"]) {
      configureSound({ kit });
      playSound("select", { force: true });
      await new Promise((resolve) => setTimeout(resolve, 60));
    }
    return isSoundLive();
  });
  assert.equal(live, true);
});

test("the page threw no errors", () => {
  assert.deepEqual(errors, []);
});
