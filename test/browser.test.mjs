// Runs the built package in a real browser: every sound is rendered offline and measured, and real
// presses on the page are checked to play what they should. WOODNOTE_BROWSER picks the browser:
// chrome (the default, the Chrome installed on the machine), firefox or webkit (Playwright's builds).
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { chromium, firefox, webkit } from "playwright-core";

const BROWSER = process.env.WOODNOTE_BROWSER ?? "chrome";
const LAUNCH = {
  // Lets audio start without a gesture, so a test shows what woodnote did, not whether the headless
  // browser counted a click as a gesture.
  chrome: () => chromium.launch({ channel: "chrome", args: ["--autoplay-policy=no-user-gesture-required"] }),
  firefox: () =>
    firefox.launch({ firefoxUserPrefs: { "media.autoplay.default": 0, "media.autoplay.block-webaudio": false } }),
  webkit: () => webkit.launch(),
};
if (!LAUNCH[BROWSER]) throw new Error(`WOODNOTE_BROWSER is chrome, firefox or webkit, not "${BROWSER}"`);
import { cp, rm } from "node:fs/promises";
import { serve } from "../scripts/serve.mjs";

/** A second copy of the built package, as a bundle with two versions of woodnote would have. */
const COPY = new URL("./copy-dist/", import.meta.url);

let server;
let browser;
let page;
const errors = [];

before(async () => {
  await cp(new URL("../dist/", import.meta.url), COPY, { recursive: true });
  server = await serve(0);
  browser = await LAUNCH[BROWSER]();
  page = await browser.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/test/page.html`);
  await page.waitForFunction(() => "woodnote" in window);
});

after(async () => {
  await browser?.close();
  server?.close();
  await rm(COPY, { recursive: true, force: true });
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

/** How far `name` in `kit` is from wood, averaged over six renders of each. */
const averageGap = (kit, name) =>
  page.evaluate(
    async ([kit, name]) => {
      const { renderSound, configureSound } = window.woodnote;
      const loudness = async (inKit) => {
        configureSound({ kit: inKit });
        const buffer = await renderSound(name, { step: 3, x: 0.2 }, 3);
        const samples = [...buffer.getChannelData(0), ...buffer.getChannelData(1)];
        const peak = samples.reduce((most, s) => Math.max(most, Math.abs(s)), 0);
        const heard = samples.filter((s) => Math.abs(s) > peak / 100);
        return 10 * Math.log10(heard.reduce((sum, s) => sum + s * s, 0) / Math.max(1, heard.length));
      };
      let total = 0;
      for (let i = 0; i < 6; i++) total += (await loudness(kit)) - (await loudness("wood"));
      configureSound({ kit: "wood" });
      return total / 6;
    },
    [kit, name]
  );

test("switching kits keeps a page about as loud", async () => {
  const names = Object.keys(rendered.wood);
  for (const kit of Object.keys(rendered)) {
    const gaps = names.map((name) => rendered[kit][name].loudness - rendered.wood[name].loudness);
    const mean = gaps.reduce((a, b) => a + b) / gaps.length;
    assert.ok(Math.abs(mean) < 3, `${kit} is ${mean.toFixed(1)} dB from wood on average`);
    for (const [i, gap] of gaps.entries()) {
      // Noise starts at a random point each time, so one render can land a dB either way: a sound near
      // the limit is measured again, as the average of several.
      const settled = Math.abs(gap) < 8 ? gap : await averageGap(kit, names[i]);
      assert.ok(Math.abs(settled) < 8, `${kit} ${names[i]} is ${settled.toFixed(1)} dB from wood`);
    }
  }
});

/**
 * The pitch of one bar in each key, by autocorrelation over 50–150 ms, once the strike's noise and
 * overtone have gone. `name` must play a single mallet note between 350 and 900 Hz.
 */
const pitchesIn = (name, keys) =>
  page.evaluate(
    async ([name, keys]) => {
      const { renderSound, configureSound } = window.woodnote;
      const pitches = [];
      for (const key of keys) {
        configureSound({ key });
        const buffer = await renderSound(name, { step: 0, x: 0.5 }, 0.3);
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
        pitches.push(rate / bestLag);
      }
      configureSound({ key: "D" });
      return pitches;
    },
    [name, keys]
  );

test("a key moves the notes that are played", async () => {
  const [inD, inA] = await pitchesIn("select", ["D", "A"]);
  // select's first bar is the root an octave up: D5 (587.33 Hz) in D, A4 (440 Hz) in A.
  assert.ok(Math.abs(inD - 587.33) < 15, `D: ${inD} Hz`);
  assert.ok(Math.abs(inA - 440) < 15, `A: ${inA} Hz`);
});

test("a defined sound plays every instrument in every kit, heard, under full scale and unbroken", async () => {
  const kits = await page.evaluate(async () => {
    const { KIT_NAMES, defineSound, renderSound, configureSound } = window.woodnote;
    const everything = defineSound("everything", {
      room: 0.3,
      play: ({ mallet, chime, marimba, bloom, glow, air, swish, blip, note, drift, step }) => {
        air(2400 * drift(0.1));
        blip(330, { glideTo: 190 });
        swish(500, 3000, { pan: [-0.3, 0.3] });
        mallet(note(5 + step), { at: 0.05 });
        chime(note(10), { at: 0.1, ratio: 3.5, brightness: 1 });
        marimba(note(3), { at: 0.15, linger: 0.5, pan: 0.2 });
        glow([note(-5), note(-2)], { at: 0.2, from: 1400, to: 200 });
        bloom(note(-10), { at: 0.2, length: 1.5 });
      },
    });
    const out = {};
    for (const kit of KIT_NAMES) {
      configureSound({ kit });
      const buffer = await renderSound(everything, { step: 2, x: 0.8 }, 3);
      let peak = 0;
      let broken = 0;
      for (let c = 0; c < buffer.numberOfChannels; c++) {
        for (const sample of buffer.getChannelData(c)) {
          if (!Number.isFinite(sample)) broken++;
          else peak = Math.max(peak, Math.abs(sample));
        }
      }
      out[kit] = { peak, broken };
    }
    configureSound({ kit: "wood" });
    return out;
  });
  for (const [kit, { peak, broken }] of Object.entries(kits)) {
    assert.equal(broken, 0, `${kit} has broken samples`);
    assert.ok(peak > 0.005, `${kit} is silent (peak ${peak})`);
    assert.ok(peak < 1, `${kit} clips (peak ${peak})`);
  }
});

test("a defined sound is in the key in use", async () => {
  await page.evaluate(() =>
    window.woodnote.defineSound("bar", { play: ({ mallet, note }) => mallet(note(5)) })
  );
  const [inD, inA] = await pitchesIn("bar", ["D", "A"]);
  assert.ok(Math.abs(inD - 587.33) < 15, `D: ${inD} Hz`);
  assert.ok(Math.abs(inA - 440) < 15, `A: ${inA} Hz`);
});

test("at places a part in time and level scales it", async () => {
  const { before, after, full, half } = await page.evaluate(async () => {
    const { defineSound, renderSound } = window.woodnote;
    const peak = (data, from = 0, to = data.length) => {
      let most = 0;
      for (let i = from; i < to; i++) most = Math.max(most, Math.abs(data[i]));
      return most;
    };
    // renderSound starts a sound 10 ms in, so a part at 0.5s starts at 0.51s.
    const late = await renderSound(defineSound("late", { play: ({ chime, note }) => chime(note(10), { at: 0.5 }) }), {}, 1.2);
    const data = late.getChannelData(0);
    const rate = late.sampleRate;
    const loud = await renderSound(defineSound("loud", { play: ({ chime, note }) => chime(note(10)) }));
    const soft = await renderSound(defineSound("soft", { play: ({ chime, note }) => chime(note(10), { level: 0.5 }) }));
    return {
      before: peak(data, 0, Math.round(0.5 * rate)),
      after: peak(data, Math.round(0.52 * rate)),
      full: peak(loud.getChannelData(0)),
      half: peak(soft.getChannelData(0)),
    };
  });
  assert.ok(before < 1e-6, `heard before its time (${before})`);
  assert.ok(after > 0.005, `not heard after its time (${after})`);
  assert.ok(half / full > 0.45 && half / full < 0.55, `ratio ${half / full}`);
});

test("the first sound through a new engine is as loud as the same sound later", async () => {
  // A new limiter in Chrome holds the first sound through it down, as much as 15 dB. A file is the
  // hardest case: its sound starts at the very first sample.
  const gaps = await page.evaluate(async () => {
    const { defineSound, renderSound, exportSound } = window.woodnote;
    const twice = defineSound("twice", {
      play: ({ blip }) => {
        blip(800, { decay: 0.03 });
        blip(800, { at: 0.5, decay: 0.03 });
      },
    });
    const gap = (data) => {
      const half = Math.round(0.4 * 44100);
      const peak = (part) => part.reduce((most, s) => Math.max(most, Math.abs(s)), 0);
      return 20 * Math.log10(peak(data.subarray(0, half)) / peak(data.subarray(half)));
    };
    const rendered = (await renderSound(twice, {}, 1)).getChannelData(0);
    // Float samples after the 44-byte header, left and right in turn.
    const stereo = new Float32Array((await exportSound(twice, { sampleRate: 44100, bitDepth: 32 })).buffer, 44);
    const left = stereo.filter((_, i) => i % 2 === 0);
    return { rendered: gap(rendered), exported: gap(left) };
  });
  for (const [where, gap] of Object.entries(gaps)) {
    assert.ok(Math.abs(gap) < 1, `${where}, the first blip is ${gap.toFixed(1)} dB from the second`);
  }
});

test("exportSound makes a WAV file in the browser, and refuses a sound that doesn't exist", async () => {
  const result = await page.evaluate(async () => {
    const { exportSound } = window.woodnote;
    const bytes = await exportSound("success", { sampleRate: 44100 });
    const view = new DataView(bytes.buffer);
    const missing = await exportSound("nowhere-at-all").then(
      () => "played",
      (error) => error.message
    );
    return {
      riff: String.fromCharCode(...bytes.subarray(0, 4)),
      rate: view.getUint32(24, true),
      bits: view.getUint16(34, true),
      seconds: view.getUint32(40, true) / 4 / 44100,
      missing,
    };
  });
  assert.equal(result.riff, "RIFF");
  assert.equal(result.rate, 44100);
  assert.equal(result.bits, 16);
  assert.ok(result.seconds > 0.5 && result.seconds < 4, `success lasts ${result.seconds}s`);
  assert.match(result.missing, /no sound called "nowhere-at-all"/);
});

test("a seed makes a sound, even one with drift of its own, render and export the same each time", async () => {
  // Chrome isn't bit-exact from one render to the next: the same graph can differ around 130 dB under
  // its peak, which can round a few 16-bit samples a step the other way. node-web-audio-api is exact
  // (export.test.mjs). Here, the same means within that step; different means far more.
  const seen = await page.evaluate(async () => {
    const { defineSound, exportSound, renderSound } = window.woodnote;
    const wobbly = defineSound("wobbly", { play: ({ air, mallet, note, drift }) => (air(2400 * drift(0.2)), mallet(note(5) * drift(0.02))) });
    /** The largest difference between two 16-bit files, in steps, and how many samples differ. */
    const apart = async (name, seedA, seedB) => {
      const [a, b] = [await exportSound(name, { seed: seedA, sampleRate: 22050 }), await exportSound(name, { seed: seedB, sampleRate: 22050 })];
      if (a.length !== b.length) return { steps: Infinity, samples: Infinity };
      const [x, y] = [new Int16Array(a.buffer, 44), new Int16Array(b.buffer, 44)];
      let steps = 0;
      let samples = 0;
      for (let i = 0; i < x.length; i++) {
        const gap = Math.abs(x[i] - y[i]);
        if (gap) samples++;
        steps = Math.max(steps, gap);
      }
      return { steps, samples, length: x.length };
    };
    const rendered = async (seed) => (await renderSound("landing", { seed }, 1)).getChannelData(0);
    const [r1, r2, r3] = [await rendered(9), await rendered(9), await rendered(10)];
    const peak = r1.reduce((most, s) => Math.max(most, Math.abs(s)), 0);
    const furthest = (a, b) => a.reduce((most, s, i) => Math.max(most, Math.abs(s - b[i])), 0) / peak;
    return {
      same: await apart(wobbly, 5, 5),
      other: await apart(wobbly, 5, 6),
      unseeded: await apart("tap"),
      render: furthest(r1, r2),
      renderOther: furthest(r1, r3),
    };
  });
  assert.ok(seen.same.steps <= 1 && seen.same.samples < seen.same.length / 100, `the same seed exported files ${JSON.stringify(seen.same)} apart`);
  assert.ok(seen.other.steps > 100, `another seed exported nearly the same file (${seen.other.steps} steps apart)`);
  assert.ok(seen.unseeded.steps > 1, "two exports without a seed were the same");
  assert.ok(seen.render < 1e-5, `the same seed rendered samples ${seen.render} of the peak apart`);
  assert.ok(seen.renderOther > 1e-3, "another seed rendered nearly the same samples");
});

test("rendering a sound that doesn't exist warns and renders silence", async () => {
  const { peak, said } = await page.evaluate(async () => {
    const said = [];
    const warn = console.warn;
    console.warn = (...args) => said.push(args.join(" "));
    try {
      const buffer = await window.woodnote.renderSound("nowhere");
      return { peak: buffer.getChannelData(0).reduce((most, s) => Math.max(most, Math.abs(s)), 0), said };
    } finally {
      console.warn = warn;
    }
  });
  assert.equal(peak, 0);
  assert.match(said[0], /no sound called "nowhere"/);
});

test("a sound's own volume scales it", async () => {
  const ratio = await page.evaluate(async () => {
    const { renderSound } = window.woodnote;
    const peakOf = async (options) =>
      (await renderSound("notice", options)).getChannelData(0).reduce((peak, sample) => Math.max(peak, Math.abs(sample)), 0);
    return (await peakOf({ volume: 0.5 })) / (await peakOf({}));
  });
  assert.ok(ratio > 0.4 && ratio < 0.6, `ratio ${ratio}`);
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
  const running = () => window.audioState() === "running";
  assert.equal(await page.evaluate(running), false);
  await page.click("#press");
  await page.waitForFunction(running, null, { timeout: 3000 });
});

test("changing kit while the engine is live rebuilds it and keeps playing", async () => {
  const live = await page.evaluate(async () => {
    const { configureSound, playSound, isSoundUnlocked } = window.woodnote;
    for (const kit of ["glass", "felt", "chip", "wood"]) {
      configureSound({ kit });
      playSound("select", { force: true });
      await new Promise((resolve) => setTimeout(resolve, 60));
    }
    return isSoundUnlocked();
  });
  assert.equal(live, true);
});

test("a press on a control that names a defined sound plays it", async () => {
  await page.evaluate(() => {
    window.coins = 0;
    window.woodnote.defineSound("coin", {
      play: ({ chime, note }) => {
        window.coins++;
        chime(note(10));
      },
    });
    document.body.insertAdjacentHTML("beforeend", "<button id='coin' data-sound='coin'>Collect</button>");
  });
  await page.click("#coin");
  assert.equal(await page.evaluate(() => window.coins), 1);
  await page.evaluate(() => document.getElementById("coin").remove());
});

test("a defined sound that fails is reported and breaks nothing", async () => {
  const said = await page.evaluate(() => {
    const { defineSound, playSound } = window.woodnote;
    const said = [];
    const error = console.error;
    console.error = (...args) => said.push(args.map(String).join(" "));
    try {
      playSound(defineSound("broken", { play: () => { throw new Error("oops"); } }));
      // A note's place where a frequency goes: 5 Hz, which no one could hear.
      playSound(defineSound("too-low", { play: ({ mallet }) => mallet(5) }));
    } finally {
      console.error = error;
    }
    return said;
  });
  assert.equal(said.length, 2);
  assert.match(said[0], /"broken" couldn't play\. Error: oops/);
  assert.match(said[1], /mallet takes a frequency from 20 to 20000 Hz, such as note\(5\), not 5\./);
});

/** How many sound sources `action` starts on the live audio context. */
async function startedBy(on, action) {
  await on.evaluate(() => (window.started = 0));
  await action();
  await on.waitForTimeout(80);
  return on.evaluate(() => window.started);
}

test("a slider is heard as it reaches each tenth of its range, not for every value", async () => {
  await page.focus("#slider");
  // From 50, four steps right stay on the sixth tenth (51 to 54); the fifth reaches the next one.
  const fourRight = async () => {
    for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowRight");
  };
  assert.equal(await startedBy(page, fourRight), 0);
  assert.ok((await startedBy(page, () => page.keyboard.press("ArrowRight"))) > 0, "no sound at 55");
});

test("an arrow key that moves the choice in a tab list is heard, at once or a tick later; focus alone is not", async () => {
  await page.evaluate(() => {
    for (const how of ["at-once", "a-tick-later", "focus-only"]) {
      const tabs = [0, 1, 2].map((i) => `<button role="tab" aria-selected="${i === 0}" tabindex="${i ? -1 : 0}">Tab ${i}</button>`);
      document.body.insertAdjacentHTML("beforeend", `<div role="tablist" id="${how}">${tabs.join("")}</div>`);
      const list = document.getElementById(how);
      list.addEventListener("keydown", (event) => {
        if (event.key !== "ArrowRight") return;
        const all = [...list.children];
        const next = all[(all.indexOf(document.activeElement) + 1) % all.length];
        const choose = () => {
          next.focus();
          if (how !== "focus-only") for (const tab of all) tab.setAttribute("aria-selected", String(tab === next));
        };
        // Some libraries move focus, and the choice with it, in a timer of their own.
        if (how === "a-tick-later") setTimeout(choose);
        else choose();
      });
    }
  });
  const arrow = async (how) => {
    await page.focus(`#${how} [role=tab]`);
    return startedBy(page, () => page.keyboard.press("ArrowRight"));
  };
  assert.ok((await arrow("at-once")) > 0, "a choice moved at once wasn't heard");
  assert.ok((await arrow("a-tick-later")) > 0, "a choice moved a tick later wasn't heard");
  assert.equal(await arrow("focus-only"), 0, "moving focus alone made a sound");
  await page.evaluate(() => document.querySelectorAll("[role=tablist]").forEach((list) => list.remove()));
});

test("choosing in a drop-down list is heard", async () => {
  await page.evaluate(() =>
    document.body.insertAdjacentHTML("beforeend", "<select id='pick'><option>One</option><option>Two</option></select>")
  );
  assert.ok((await startedBy(page, () => page.selectOption("#pick", "Two"))) > 0);
  await page.evaluate(() => document.getElementById("pick").remove());
});

test("a checkbox input with role=switch is heard once, like any checkbox", async () => {
  await page.evaluate(() =>
    document.body.insertAdjacentHTML(
      "beforeend",
      `<label id="plain-box"><input type="checkbox" checked> Plain</label>
       <label id="switch-box"><input type="checkbox" role="switch" checked> Switch</label>`
    )
  );
  // Turning each off: a plain checkbox plays deselect; the switch used to play select at the press too.
  const plain = await startedBy(page, () => page.click("#plain-box input"));
  const asSwitch = await startedBy(page, () => page.click("#switch-box input"));
  assert.ok(plain > 0, "the plain checkbox made no sound");
  assert.equal(asSwitch, plain);
  await page.evaluate(() => document.querySelectorAll("#plain-box, #switch-box").forEach((el) => el.remove()));
});

test("hover is silent unless attachSounds was asked for it", async () => {
  await page.mouse.move(1, 1);
  assert.equal(await startedBy(page, () => page.hover("#press")), 0);
});

test("with hover on, a hover is heard once audio runs, and never starts it", async () => {
  const hoverPage = await browser.newPage();
  hoverPage.on("pageerror", (error) => errors.push(error.message));
  await hoverPage.goto(`http://127.0.0.1:${server.address().port}/test/page.html?hover`);
  await hoverPage.waitForFunction(() => "woodnote" in window);
  await hoverPage.hover("#press");
  await hoverPage.waitForTimeout(80);
  const running = () => window.audioState() === "running";
  assert.equal(await hoverPage.evaluate(running), false, "a hover woke audio");
  // A click on text that isn't a control wakes audio without a sound of its own.
  await hoverPage.click("#blank");
  await hoverPage.waitForFunction(running, null, { timeout: 3000 });
  await hoverPage.mouse.move(1, 1);
  assert.ok((await startedBy(hoverPage, () => hoverPage.hover("#press"))) > 0, "hover made no sound");
  // Moving within the same control is still the one hover.
  const box = await hoverPage.locator("#press").boundingBox();
  assert.equal(await startedBy(hoverPage, () => hoverPage.mouse.move(box.x + 2, box.y + 2)), 0);
  await hoverPage.close();
});

// The swipe is sent through Chrome's DevTools protocol, which only Chrome has.
const CHROME_ONLY = BROWSER !== "chrome" && "the swipe is sent through Chrome's DevTools protocol";

test("on a touch screen, a scroll that starts on a link is silent and a tap is heard", { skip: CHROME_ONLY }, async () => {
  const phone = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 700 } });
  const touchPage = await phone.newPage();
  touchPage.on("pageerror", (error) => errors.push(error.message));
  await touchPage.goto(`http://127.0.0.1:${server.address().port}/test/page.html`);
  await touchPage.waitForFunction(() => "woodnote" in window);
  await touchPage.evaluate(() => {
    const links = Array.from({ length: 80 }, (_, i) => `<a href="#to-${i}" style="display:block;padding:20px">Link ${i}</a>`);
    document.body.insertAdjacentHTML("afterbegin", `<nav id="links">${links.join("")}</nav>`);
    window.woodnote.prepareSound(true);
  });
  await touchPage.waitForFunction(() => window.woodnote.isSoundUnlocked(), null, { timeout: 3000 });

  const cdp = await phone.newCDPSession(touchPage);
  const touch = (type, y) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: 120, y }] });
  const swipe = async () => {
    await touch("touchStart", 500);
    for (let y = 490; y >= 200; y -= 10) {
      await touch("touchMove", y);
      await touchPage.waitForTimeout(8);
    }
    await touch("touchEnd", 200);
    await touchPage.waitForTimeout(300);
  };
  assert.equal(await startedBy(touchPage, swipe), 0, "a scroll made a sound");
  assert.ok((await touchPage.evaluate(() => scrollY)) > 100, "the swipe didn't scroll");

  await touchPage.evaluate(() => scrollTo(0, 0));
  assert.ok((await startedBy(touchPage, () => touchPage.tap("#links a"))) > 0, "a tap made no sound");
  await phone.close();
});

test("defining a built-in name replaces that sound, in attachSounds too", async () => {
  const own = await browser.newPage();
  own.on("pageerror", (error) => errors.push(error.message));
  await own.goto(`http://127.0.0.1:${server.address().port}/test/page.html`);
  await own.waitForFunction(() => "woodnote" in window);
  await own.evaluate(() => {
    window.taps = 0;
    window.woodnote.defineSound("tap", {
      play: ({ air }) => {
        window.taps++;
        air(3000);
      },
    });
  });
  await own.click("#press");
  // A browser may take a moment to start audio on a new page; the tap plays once it has.
  await own.waitForFunction(() => window.taps > 0, null, { timeout: 2000 }).catch(() => {});
  await own.waitForTimeout(150);
  assert.equal(await own.evaluate(() => window.taps), 1);
  await own.close();
});

/**
 * A test page whose output is measured: `peak()` is the loudest sample, in dBFS, of the last 0.17 s
 * that reached the speakers, from every engine on the page's audio context. `where` is the browser, or a
 * context to share with other pages, as tabs of one site share storage.
 */
async function listeningPage(query = "", where = browser) {
  const listening = await where.newPage();
  listening.on("pageerror", (error) => errors.push(error.message));
  await listening.addInitScript(() => {
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (target, ...rest) {
      if (target instanceof AudioDestinationNode && !(this.context instanceof OfflineAudioContext)) {
        if (!window.ear) {
          window.ear = this.context.createAnalyser();
          window.ear.fftSize = 8192;
        }
        connect.call(this, window.ear);
      }
      return connect.call(this, target, ...rest);
    };
    window.peak = () => {
      if (!window.ear) return -Infinity;
      const data = new Float32Array(window.ear.fftSize);
      window.ear.getFloatTimeDomainData(data);
      return 20 * Math.log10(data.reduce((most, s) => Math.max(most, Math.abs(s)), 1e-9));
    };
    window.wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    // The loudest peak over the next `ms`: a sound that starts a little late on a busy machine is still heard.
    window.loudest = async (ms) => {
      let most = -Infinity;
      for (const end = performance.now() + ms; performance.now() < end; await wait(15)) most = Math.max(most, peak());
      return most;
    };
  });
  await listening.goto(`http://127.0.0.1:${server.address().port}/test/page.html${query}`);
  await listening.waitForFunction(() => "woodnote" in window);
  return listening;
}

/**
 * Starts audio on `on` and waits for it, for a test about what happens once sound plays. Firefox can take
 * a second to start audio on a fresh page, longer than a sound waits for it, and a sound that waited too
 * long is dropped.
 */
async function startAudio(on) {
  await on.evaluate(() => window.woodnote.prepareSound());
  await on.waitForFunction(() => window.audioState() === "running", null, { timeout: 5000 });
}

test("turning sound off stops what is playing, and sound-off is still heard going", async () => {
  const listening = await listeningPage();
  await startAudio(listening);
  const heard = await listening.evaluate(async () => {
    const { playSound, setSoundEnabled, toggleSound } = window.woodnote;
    const heard = {};
    playSound("landing");
    await wait(500);
    heard.landing = peak();
    setSoundEnabled(false);
    await wait(400);
    heard.afterOff = peak();

    setSoundEnabled(true);
    playSound("landing");
    await wait(500);
    toggleSound();
    heard.soundOff = await loudest(300);
    await wait(2350);
    heard.afterToggle = peak();
    return heard;
  });
  await listening.close();
  assert.ok(heard.landing > -40, `landing was quiet before the stop (${heard.landing.toFixed(1)} dB)`);
  assert.ok(heard.afterOff < -100, `still heard after turning off (${heard.afterOff.toFixed(1)} dB)`);
  assert.ok(heard.soundOff > -50, `sound-off wasn't heard (${heard.soundOff.toFixed(1)} dB)`);
  // sound-off's room has rung out by then; landing would still be playing.
  assert.ok(heard.afterToggle < -60, `still heard after the switch (${heard.afterToggle.toFixed(1)} dB)`);
});

test("turning sound off in one tab stops a sound playing in another", async () => {
  const site = await browser.newContext();
  const [one, two] = [await listeningPage("", site), await listeningPage("", site)];
  for (const tab of [one, two]) await startAudio(tab);
  for (const tab of [one, two]) await tab.evaluate(() => window.woodnote.configureSound({ storageKey: "two-tabs" }));
  const before = await two.evaluate(async () => {
    window.woodnote.playSound("landing");
    await wait(500);
    return peak();
  });
  await one.evaluate(() => window.woodnote.setSoundEnabled(false));
  const after = await two.evaluate(async () => {
    await wait(400);
    return { on: window.woodnote.isSoundEnabled(), peak: peak() };
  });
  await site.close();
  assert.ok(before > -40, `landing was quiet (${before.toFixed(1)} dB)`);
  assert.equal(after.on, false, "the other tab still has sounds on");
  assert.ok(after.peak < -100, `still heard in the other tab (${after.peak.toFixed(1)} dB)`);
});

test("audio rests after a while with nothing to play, and the next sound wakes it", async () => {
  const listening = await listeningPage();
  await startAudio(listening);
  const seen = await listening.evaluate(async () => {
    const { setRestDelay } = await import("/dist/page.js");
    setRestDelay(300);
    const { playSound, isSoundUnlocked } = window.woodnote;
    playSound("tap");
    await wait(100);
    const playing = ear.context.state;
    await wait(800);
    const rested = ear.context.state;
    const live = isSoundUnlocked();
    window.started = 0;
    // When each source was asked to start, against the audio clock then, for the message.
    const starts = [];
    const begins = [OscillatorNode, AudioBufferSourceNode].map((Node) => {
      const begin = Node.prototype.start;
      Node.prototype.start = function (when = 0, ...rest) {
        starts.push(`${when.toFixed(3)}@${this.context.currentTime.toFixed(3)}`);
        return begin.call(this, when, ...rest);
      };
      return [Node, begin];
    });
    // Back to the usual wait, so audio doesn't rest again while the next sound is listened for. Waking
    // takes a browser from 30 ms to well over 500 on a slow machine, so the sound may wait for it.
    setRestDelay(30_000);
    playSound("notice", { waitMs: 5000 });
    // What happened, every 50 ms, for the message if the sound isn't heard.
    const timeline = [];
    let heard = -Infinity;
    for (const end = performance.now() + 1500; performance.now() < end; await wait(50)) {
      const level = peak();
      heard = Math.max(heard, level);
      timeline.push(`${ear.context.state} t=${ear.context.currentTime.toFixed(3)} ${level.toFixed(0)}dB`);
    }
    for (const [Node, begin] of begins) Node.prototype.start = begin;
    return { playing, rested, live, woke: ear.context.state, started: window.started, heard, timeline, starts };
  });
  await listening.close();
  assert.equal(seen.playing, "running");
  assert.equal(seen.rested, "suspended", "audio kept running with nothing to play");
  assert.equal(seen.live, true, "resting counted as the browser holding audio");
  assert.equal(seen.woke, "running", "the next sound didn't wake audio");
  assert.ok(
    seen.started > 0 && seen.heard > -60,
    `the next sound wasn't heard (${seen.heard.toFixed(1)} dB, ${seen.started} sources started at ${seen.starts.join(" ")}): ${seen.timeline.join(", ")}`
  );
});

test("audio woodnote rested starts again when the mouse moves, before any press", async () => {
  const listening = await listeningPage();
  await startAudio(listening);
  const rested = await listening.evaluate(async () => {
    const { setRestDelay } = await import("/dist/page.js");
    setRestDelay(200);
    window.woodnote.playSound("tap");
    await wait(700);
    setRestDelay(30_000);
    return ear.context.state;
  });
  await listening.mouse.move(40, 40);
  await listening.mouse.move(80, 60);
  const woke = await listening
    .waitForFunction(() => ear.context.state === "running", null, { timeout: 5000 })
    .then(() => true, () => false);
  await listening.close();
  assert.equal(rested, "suspended", "audio didn't rest");
  assert.ok(woke, "moving the mouse didn't wake audio");
});

test("stopSounds stops what is playing, and the next sound is heard", async () => {
  const listening = await listeningPage();
  await startAudio(listening);
  const heard = await listening.evaluate(async () => {
    const { playSound, stopSounds } = window.woodnote;
    playSound("landing");
    await wait(500);
    const playing = peak();
    stopSounds();
    await wait(300);
    const stopped = peak();
    playSound("notice");
    return { playing, stopped, next: await loudest(400) };
  });
  await listening.close();
  assert.ok(heard.playing > -40, `landing was quiet (${heard.playing.toFixed(1)} dB)`);
  assert.ok(heard.stopped < -100, `still heard after stopSounds (${heard.stopped.toFixed(1)} dB)`);
  assert.ok(heard.next > -50, `the next sound wasn't heard (${heard.next.toFixed(1)} dB)`);
});

test("a new volume reaches a sound already playing", async () => {
  const listening = await listeningPage();
  await startAudio(listening);
  const [before, after] = await listening.evaluate(async () => {
    const { playSound, configureSound } = window.woodnote;
    playSound("landing");
    await wait(500);
    const before = peak();
    configureSound({ volume: 0 });
    await wait(300);
    return [before, peak()];
  });
  await listening.close();
  assert.ok(before > -40, `landing was quiet (${before.toFixed(1)} dB)`);
  assert.ok(after < -100, `still heard at volume 0 (${after.toFixed(1)} dB)`);
});

/**
 * Holds audio as a browser does before the visitor's first press: suspended, with resume() refused.
 * `window.resumes` counts the times it was asked to start. Runs in the page.
 */
function holdAudio() {
  let pressed = false;
  window.resumes = 0;
  addEventListener("pointerdown", (event) => event.isTrusted && (pressed = true), true);
  const Real = window.AudioContext;
  window.AudioContext = class extends Real {
    constructor(options) {
      super(options);
      if (!pressed) super.suspend();
    }
    resume() {
      window.resumes++;
      return pressed ? super.resume() : Promise.reject(new DOMException("held", "NotAllowedError"));
    }
  };
}

/** A test page with audio held, and the engine built. */
async function heldPage() {
  const held = await browser.newPage();
  held.on("pageerror", (error) => errors.push(error.message));
  await held.addInitScript(holdAudio);
  await held.goto(`http://127.0.0.1:${server.address().port}/test/page.html`);
  await held.waitForFunction(() => "woodnote" in window);
  await held.evaluate(() => window.woodnote.prepareSound());
  await held.waitForTimeout(300);
  return held;
}

test("a sound asked for while the browser holds audio is dropped, not played late on the first press", async () => {
  const held = await heldPage();

  const asked = async () => {
    await held.evaluate(() => ["error", "success", "complete"].forEach((name) => window.woodnote.playSound(name)));
    await held.waitForTimeout(1200);
  };
  assert.equal(await startedBy(held, asked), 0, "sounds were lined up while audio was held");
  const press = async () => {
    await held.click("#press");
    await held.waitForTimeout(200);
  };
  const first = await startedBy(held, press);
  const second = await startedBy(held, press);
  assert.ok(first > 0, "the first press wasn't heard");
  assert.equal(first, second, "the first press played more than a press does");
  await held.close();
});

test("before the visitor's first press audio isn't asked to start, and a sound given waitMs waits for it", async () => {
  const held = await browser.newPage();
  held.on("pageerror", (error) => errors.push(error.message));
  await held.addInitScript(holdAudio);
  // From the page itself: Playwright's evaluate counts as a press, and would let audio start.
  await held.addInitScript(() =>
    addEventListener("load", () => {
      window.pressedBefore = navigator.userActivation.hasBeenActive;
      const { prepareSound, playSound } = window.woodnote;
      prepareSound();
      playSound("tap");
      playSound("success", { waitMs: 5000 });
    })
  );
  await held.goto(`http://127.0.0.1:${server.address().port}/test/page.html`);
  await held.waitForTimeout(1200);
  const { asked, pressedBefore } = await held.evaluate(() => ({ asked: window.resumes, pressedBefore: window.pressedBefore }));
  assert.equal(pressedBefore, false, "the page had been pressed before the test began");
  // A refused resume() only prints a warning in Chrome's console.
  assert.equal(asked, 0, "audio was asked to start before any press");
  const press = async () => {
    await held.click("#press");
    await held.waitForTimeout(200);
  };
  const first = await startedBy(held, press);
  const second = await startedBy(held, press);
  assert.ok(first > second, `the waiting sound didn't play with the first press (${first} sources, then ${second})`);
  await held.close();
});

/** A fresh test page with a widget, `#widget`, holding a button, `#inside`. */
async function pageWithWidget() {
  const fresh = await browser.newPage();
  fresh.on("pageerror", (error) => errors.push(error.message));
  await fresh.addInitScript(() => {
    window.contexts = 0;
    const Real = window.AudioContext;
    window.AudioContext = class extends Real {
      constructor(options) {
        super(options);
        window.contexts++;
      }
    };
  });
  await fresh.goto(`http://127.0.0.1:${server.address().port}/test/page.html`);
  await fresh.waitForFunction(() => "woodnote" in window);
  await fresh.evaluate(() =>
    document.body.insertAdjacentHTML("beforeend", '<div id="widget"><button id="inside">Inside</button></div>')
  );
  return fresh;
}

test("a press is heard once, by the woodnote attached nearest to it", async () => {
  const fresh = await pageWithWidget();
  await fresh.evaluate(() => {
    const { createWoodnote, attachSounds, defineSound } = window.woodnote;
    window.heard = [];
    defineSound("tap", { play: ({ air }) => (window.heard.push("page"), air(3000)) });
    const widget = createWoodnote({ kit: "glass", storageKey: null });
    widget.defineSound("tap", { play: ({ air }) => (window.heard.push("widget"), air(3000)) });
    window.detach = attachSounds(document.querySelector("#widget"), { woodnote: widget });
  });
  await fresh.click("#inside");
  await fresh.click("#press");
  // The first press starts audio, and its sounds play once the browser's audio clock is moving.
  await fresh.waitForFunction(() => window.heard.length >= 2, null, { timeout: 3000 }).catch(() => {});
  await fresh.waitForTimeout(100);
  const first = await fresh.evaluate(() => window.heard.splice(0));
  // Once the widget lets go, the page hears presses inside it again.
  await fresh.evaluate(() => window.detach());
  await fresh.waitForTimeout(60);
  await fresh.click("#inside");
  await fresh.waitForFunction(() => window.heard.length >= 1, null, { timeout: 3000 }).catch(() => {});
  await fresh.waitForTimeout(100);
  const second = await fresh.evaluate(() => window.heard.splice(0));
  await fresh.close();
  assert.deepEqual(first, ["widget", "page"]);
  assert.deepEqual(second, ["page"]);
});

test("two copies of woodnote on a page share one audio context and hear a press once", async () => {
  const fresh = await pageWithWidget();
  const seen = await fresh.evaluate(async () => {
    const other = await import("/test/copy-dist/index.js");
    if (other.playSound === window.woodnote.playSound) throw new Error("not a second copy");
    // The page's copy listens to the whole page; the other copy, to the widget.
    other.configureSound({ storageKey: null });
    other.attachSounds(document.querySelector("#widget"));
    other.playSound("tap", { force: true });
    window.woodnote.playSound("tap", { force: true });
    return { contexts: window.contexts };
  });
  // Audio may take a moment to start on a new page: let those two taps play, or go stale, first.
  await fresh.waitForFunction(() => window.woodnote.isSoundUnlocked(), null, { timeout: 3000 });
  await fresh.waitForTimeout(600);
  const once = await startedBy(fresh, () => fresh.click("#inside"));
  const alone = await startedBy(fresh, () => fresh.evaluate(() => window.woodnote.playSound("tap")));
  await fresh.close();
  assert.equal(seen.contexts, 1, "each copy made its own audio context");
  assert.ok(alone > 0, "a tap started nothing");
  assert.equal(once, alone, `a press inside the widget started ${once} sources, one tap starts ${alone}`);
});

test("a woodnote renders in its own kit and key, and exports with them", async () => {
  const gaps = await fresh_render();
  assert.ok(gaps.same < 1e-4, `the same settings rendered differently (${gaps.same})`);
  assert.ok(gaps.otherKey > 0.001, "another key rendered the same");
  assert.ok(gaps.otherKit > 0.001, "another kit rendered the same");
  assert.ok(gaps.exported, "exportSound didn't use the woodnote given");
});

/** Renders "select" with one seed in the page's woodnote and in others of its own. */
function fresh_render() {
  return page.evaluate(async () => {
    const { createWoodnote, renderSound, exportSound } = window.woodnote;
    const samples = async (woodnote) =>
      (await (woodnote ? woodnote.renderSound : renderSound)("select", { seed: 7 }, 0.5)).getChannelData(0);
    const most = (a, b) => a.reduce((worst, sample, i) => Math.max(worst, Math.abs(sample - b[i])), 0);
    const mine = await samples();
    const same = await samples(createWoodnote({ storageKey: null }));
    const otherKey = await samples(createWoodnote({ storageKey: null, key: "A" }));
    const otherKit = await samples(createWoodnote({ storageKey: null, kit: "chip" }));
    const chip = createWoodnote({ storageKey: null, kit: "chip" });
    const [a, b] = await Promise.all([
      exportSound("select", { seed: 7, bitDepth: 32 }),
      exportSound("select", { seed: 7, bitDepth: 32, woodnote: chip }),
    ]);
    return {
      same: most(mine, same),
      otherKey: most(mine, otherKey),
      otherKit: most(mine, otherKit),
      exported: a.length !== b.length || a.some((byte, i) => byte !== b[i]),
    };
  });
}

test("stopSounds ends every source, even notes scheduled for later", async () => {
  const listening = await listeningPage();
  await startAudio(listening);
  const left = await listening.evaluate(async () => {
    const live = [];
    for (const Node of [OscillatorNode, AudioBufferSourceNode]) {
      const start = Node.prototype.start;
      Node.prototype.start = function (...args) {
        if (!(this.context instanceof OfflineAudioContext)) {
          live.push(this);
          this.addEventListener("ended", () => live.splice(live.indexOf(this), 1));
        }
        return start.apply(this, args);
      };
    }
    window.woodnote.playSound("landing");
    await wait(400);
    const playing = live.length;
    window.woodnote.stopSounds();
    await wait(300);
    return { playing, after: live.length };
  });
  await listening.close();
  assert.ok(left.playing > 10, `landing started only ${left.playing} sources`);
  assert.equal(left.after, 0, `${left.after} sources were still running after stopSounds`);
});

test("a stopped engine lets go of its reverb, so stopping often doesn't run the page out of memory", async () => {
  const listening = await listeningPage();
  const kept = await listening.evaluate(async () => {
    const rooms = [];
    const make = BaseAudioContext.prototype.createConvolver;
    BaseAudioContext.prototype.createConvolver = function () {
      const room = make.call(this);
      if (!(this instanceof OfflineAudioContext)) rooms.push(room);
      return room;
    };
    for (let i = 0; i < 6; i++) {
      window.woodnote.playSound("tap", { force: true });
      await wait(60);
      window.woodnote.stopSounds();
    }
    window.woodnote.playSound("tap", { force: true });
    await wait(300);
    return { made: rooms.length, holding: rooms.filter((room) => room.buffer).length };
  });
  await listening.close();
  assert.ok(kept.made >= 7, `only ${kept.made} reverbs were made`);
  assert.equal(kept.holding, 1, `${kept.holding} reverbs still hold a room, where only the live one should`);
});

test("only key sounds get the shorter repeat window, not any name that starts with key", async () => {
  // Audio on this page may have rested by now; counting sources needs it running.
  await startAudio(page);
  const counts = await page.evaluate(async () => {
    const { playSound, defineSound } = window.woodnote;
    defineSound("keynote", { play: ({ mallet, note }) => mallet(note(5)) });
    const realNow = performance.now.bind(performance);
    let now = realNow() + 10_000;
    performance.now = () => now;
    const twice = async (name) => {
      window.started = 0;
      playSound(name, { force: true });
      now += 20;
      playSound(name, { force: true });
      now += 1000;
      await new Promise((resolve) => setTimeout(resolve, 50));
      return window.started;
    };
    const once = async (name) => {
      window.started = 0;
      playSound(name, { force: true });
      now += 1000;
      await new Promise((resolve) => setTimeout(resolve, 50));
      return window.started;
    };
    try {
      return { key: [await once("key"), await twice("key")], keynote: [await once("keynote"), await twice("keynote")] };
    } finally {
      performance.now = realNow;
    }
  });
  assert.ok(counts.key[0] > 0 && counts.keynote[0] > 0, `key and keynote should make a sound: ${JSON.stringify(counts)}`);
  assert.equal(counts.key[1], counts.key[0] * 2, "a second key 20 ms after the first was dropped");
  assert.equal(counts.keynote[1], counts.keynote[0], "keynote 20 ms after itself was played twice");
});

/** A fresh test page. */
async function freshPage(query = "") {
  const fresh = await browser.newPage();
  fresh.on("pageerror", (error) => errors.push(error.message));
  await fresh.goto(`http://127.0.0.1:${server.address().port}/test/page.html${query}`);
  await fresh.waitForFunction(() => "woodnote" in window);
  return fresh;
}

/** Replaces `names` with quiet sounds that write down that they played, in `window.heard`. */
function recordSounds(on, names = ["tap", "select", "deselect", "copy"]) {
  return on.evaluate((names) => {
    window.heard = [];
    for (const name of names) {
      window.woodnote.defineSound(name, { play: ({ air, step }) => (window.heard.push(step ? `${name} ${step}` : name), air(3000)) });
    }
  }, names);
}

/** What was heard after `action`, once at least `count` sounds have played or a second has passed. */
async function heardAfter(on, action, count = 1) {
  await on.evaluate(() => (window.heard = []));
  await action();
  await on.waitForFunction((count) => window.heard.length >= count, count, { timeout: 1000 }).catch(() => {});
  await on.waitForTimeout(100);
  return on.evaluate(() => window.heard);
}

test("controls inside a shadow root are heard, and the custom element around one can name its sound", async () => {
  const fresh = await freshPage();
  await recordSounds(fresh);
  await fresh.evaluate(() => {
    const make = (id, html, attributes = {}) => {
      const host = document.createElement("div");
      host.id = id;
      for (const [name, value] of Object.entries(attributes)) host.setAttribute(name, value);
      host.attachShadow({ mode: "open" }).innerHTML = html;
      document.body.append(host);
    };
    make("shadow-button", "<button>Inside</button>");
    make("shadow-copy", "<button>Copy</button>", { "data-sound": "copy" });
    make("shadow-quiet", "<button>Quiet</button>", { "data-sound": "none" });
    make("shadow-box", "<label><input type='checkbox'> Box</label>");
  });
  assert.deepEqual(await heardAfter(fresh, () => fresh.click("#shadow-button button")), ["tap"]);
  assert.deepEqual(await heardAfter(fresh, () => fresh.click("#shadow-copy button")), ["copy"]);
  assert.deepEqual(await heardAfter(fresh, () => fresh.click("#shadow-quiet button")), []);
  assert.deepEqual(await heardAfter(fresh, () => fresh.click("#shadow-box input")), ["select 2"]);
  assert.deepEqual(await heardAfter(fresh, () => fresh.click("#shadow-box input")), ["deselect 2"]);
  await fresh.close();
});

test("a checkbox in a same-origin iframe is heard when its document is attached", async () => {
  const fresh = await freshPage();
  await recordSounds(fresh);
  await fresh.evaluate(
    () =>
      new Promise((loaded) => {
        const frame = document.createElement("iframe");
        frame.id = "frame";
        frame.srcdoc = "<label><input type='checkbox'> In a frame</label> <button>Frame button</button>";
        frame.onload = () => {
          window.woodnote.attachSounds(frame.contentDocument);
          loaded();
        };
        document.body.append(frame);
      })
  );
  const frame = fresh.frameLocator("#frame");
  assert.deepEqual(await heardAfter(fresh, () => frame.locator("input").click()), ["select 2"]);
  assert.deepEqual(await heardAfter(fresh, () => frame.locator("button").click()), ["tap"]);
  await fresh.close();
});

test("Enter and Space on a control drawn with a role are heard once, and a native button's Enter once", async () => {
  const fresh = await freshPage();
  await recordSounds(fresh);
  await fresh.evaluate(() => {
    document.body.insertAdjacentHTML(
      "beforeend",
      `<div id="aria-switch" role="switch" tabindex="0" aria-checked="false">Wi-Fi</div>
       <div id="aria-button" role="button" tabindex="0">Go</div>
       <label>Name <input id="name-field"></label>`
    );
    // The page's own handlers, as a component library would write them: the switch turns on Space,
    // and the button calls click() for Enter, which woodnote can't trust and doesn't count.
    const sw = document.querySelector("#aria-switch");
    sw.addEventListener("keydown", (event) => {
      if (event.key === " " || event.key === "Enter") sw.setAttribute("aria-checked", String(sw.getAttribute("aria-checked") !== "true"));
    });
    const go = document.querySelector("#aria-button");
    go.addEventListener("keydown", (event) => event.key === "Enter" && go.click());
  });
  await fresh.focus("#aria-switch");
  assert.deepEqual(await heardAfter(fresh, () => fresh.keyboard.press(" ")), ["select 2"]);
  assert.deepEqual(await heardAfter(fresh, () => fresh.keyboard.press(" ")), ["deselect 2"]);
  await fresh.focus("#aria-button");
  assert.deepEqual(await heardAfter(fresh, () => fresh.keyboard.press("Enter")), ["tap"]);
  await fresh.focus("#press");
  assert.deepEqual(await heardAfter(fresh, () => fresh.keyboard.press("Enter")), ["tap"]);
  // Enter typed into a field is not a press.
  await fresh.focus("#name-field");
  assert.deepEqual(await heardAfter(fresh, () => fresh.keyboard.press("Enter")), []);
  await fresh.close();
});

test("rested audio stays asleep as the mouse moves while sound is off, and wakes once it is on", async () => {
  const fresh = await freshPage();
  const state = () => window.audioState();
  await fresh.evaluate(async () => {
    const { setRestDelay } = await import("/dist/page.js");
    setRestDelay(200);
    window.woodnote.playSound("tap");
    await new Promise((resolve) => setTimeout(resolve, 100));
    window.woodnote.setSoundEnabled(false);
    await new Promise((resolve) => setTimeout(resolve, 700));
    setRestDelay(30_000);
  });
  assert.equal(await fresh.evaluate(state), "suspended");
  await fresh.mouse.move(40, 40);
  await fresh.mouse.move(90, 70);
  await fresh.waitForTimeout(300);
  assert.equal(await fresh.evaluate(state), "suspended", "a mouse move woke audio with sound off");
  await fresh.evaluate(() => window.woodnote.setSoundEnabled(true));
  await fresh.mouse.move(40, 40);
  await fresh.waitForFunction(() => window.audioState() === "running", null, { timeout: 3000 });
  await fresh.close();
});

test("stopSounds calls off a sound still waiting for the first press, and waitMs: Infinity waits as long as it takes", async () => {
  const held = await heldPage();
  const press = async () => {
    await held.click("#press");
    await held.waitForTimeout(300);
  };
  // Waiting a minute, then stopped: the first press plays only its own sound.
  await held.evaluate(() => {
    window.woodnote.playSound("landing", { waitMs: 60_000 });
    window.woodnote.stopSounds();
  });
  const first = await startedBy(held, press);
  const again = await startedBy(held, press);
  assert.equal(first, again, `the stopped landing played on the first press (${first} sources, a press starts ${again})`);
  await held.close();

  const waiting = await heldPage();
  await waiting.evaluate(() => window.woodnote.playSound("notice", { waitMs: Infinity }));
  await waiting.waitForTimeout(700);
  // A click on text that isn't a control starts audio and makes no sound of its own.
  const started = await startedBy(waiting, async () => {
    await waiting.click("#blank");
    await waiting.waitForTimeout(400);
  });
  assert.ok(started > 0, "a sound given waitMs: Infinity was dropped");
  await waiting.close();
});

test("changing kit fades out what the old kit is still ringing, at once", async () => {
  const listening = await listeningPage();
  await startAudio(listening);
  const left = await listening.evaluate(async () => {
    const live = [];
    for (const Node of [OscillatorNode, AudioBufferSourceNode]) {
      const start = Node.prototype.start;
      Node.prototype.start = function (...args) {
        if (!(this.context instanceof OfflineAudioContext)) {
          live.push(this);
          this.addEventListener("ended", () => live.splice(live.indexOf(this), 1));
        }
        return start.apply(this, args);
      };
    }
    window.woodnote.playSound("landing");
    await wait(400);
    const playing = live.length;
    window.woodnote.configureSound({ kit: "glass" });
    await wait(300);
    const after = live.length;
    window.woodnote.configureSound({ kit: "wood" });
    return { playing, after };
  });
  await listening.close();
  assert.ok(left.playing > 10, `landing started only ${left.playing} sources`);
  assert.equal(left.after, 0, `${left.after} sources were still running after the kit changed`);
});

test("the same sound at another step is another press, not a repeat", async () => {
  const fresh = await freshPage();
  await recordSounds(fresh, ["select"]);
  await fresh.evaluate(() => window.woodnote.playSound("tap"));
  await fresh.waitForFunction(() => window.woodnote.isSoundUnlocked(), null, { timeout: 3000 });
  await fresh.waitForTimeout(200);
  const steps = await heardAfter(
    fresh,
    () =>
      fresh.evaluate(() => {
        const { playSound } = window.woodnote;
        playSound("select", { step: 1 });
        playSound("select", { step: 2 });
        playSound("select", { step: 2 });
      }),
    2
  );
  assert.deepEqual(steps, ["select 1", "select 2"]);
  await fresh.close();
});

test("a sound defined with one copy of woodnote is played by another copy's attachSounds", async () => {
  const fresh = await pageWithWidget();
  await fresh.evaluate(async () => {
    const other = await import("/test/copy-dist/index.js");
    other.configureSound({ storageKey: null });
    other.attachSounds(document.querySelector("#widget"));
    window.heard = [];
    // Defined with the page's copy; the press inside the widget is heard by the other copy.
    window.woodnote.defineSound("coin", { play: ({ air }) => (window.heard.push("coin"), air(3000)) });
    document.querySelector("#inside").dataset.sound = "coin";
  });
  assert.deepEqual(await heardAfter(fresh, () => fresh.click("#inside")), ["coin"]);
  await fresh.close();
});

test("with the browser's own autoplay rules, sound is unlocked by the first press even with sound off", { skip: CHROME_ONLY }, async () => {
  // Without the flag the other tests run with, Chrome holds audio until a press, as it does for visitors.
  const strict = await chromium.launch({ channel: "chrome" });
  try {
    // From the page itself: Playwright's evaluate counts as a press.
    const fresh = await strict.newPage();
    await fresh.addInitScript(() =>
      addEventListener("load", () => {
        window.woodnote.configureSound({ defaultOn: false });
        window.unlockedBefore = window.woodnote.isSoundUnlocked();
      })
    );
    await fresh.goto(`http://127.0.0.1:${server.address().port}/test/page.html`);
    await fresh.waitForFunction(() => "unlockedBefore" in window);
    assert.equal(await fresh.evaluate(() => window.unlockedBefore), false);
    await fresh.click("#blank");
    assert.equal(await fresh.evaluate(() => window.woodnote.isSoundUnlocked()), true);

    // Sound on: a tap asked for before any press is dropped, not played late with the first one.
    const second = await strict.newPage();
    await second.addInitScript(() => addEventListener("load", () => window.woodnote.playSound("tap")));
    await second.goto(`http://127.0.0.1:${server.address().port}/test/page.html`);
    await second.waitForTimeout(800);
    const started = await startedBy(second, async () => {
      await second.click("#blank");
      await second.waitForTimeout(400);
    });
    assert.equal(started, 0, "a tap from before the first press played on it");
  } finally {
    await strict.close();
  }
});

test("hover comes back to a control after the mouse visits an attachSounds nested inside", async () => {
  const fresh = await freshPage("?hover");
  await recordSounds(fresh, ["hover"]);
  await fresh.evaluate(() => {
    const inner = document.createElement("div");
    inner.innerHTML = "<button id='inner'>Inner</button>";
    document.body.append(inner);
    // Nearest the press, and without hover, so moving over its button is silent.
    window.woodnote.attachSounds(inner);
  });
  await fresh.click("#blank");
  await fresh.waitForFunction(() => window.audioState() === "running", null, { timeout: 3000 });
  await fresh.mouse.move(1, 1);
  assert.deepEqual(await heardAfter(fresh, () => fresh.hover("#press")), ["hover"]);
  assert.deepEqual(await heardAfter(fresh, () => fresh.hover("#inner"), 0), []);
  assert.deepEqual(await heardAfter(fresh, () => fresh.hover("#press")), ["hover"], "coming back to the control was silent");
  await fresh.close();
});

test("the page threw no errors", () => {
  assert.deepEqual(errors, []);
});
