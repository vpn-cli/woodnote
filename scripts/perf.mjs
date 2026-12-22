// What a sound costs a page, measured in Chrome: how many audio nodes it builds, how long playSound
// holds the main thread (mean of 25 calls, as the browser's clock only counts in tenths of a millisecond), on this machine and with the CPU slowed 4x as Lighthouse
// does to stand in for a phone, and how hard the audio thread works while someone taps quickly.
// Run with npm run perf.
import { chromium } from "playwright-core";
import { serve } from "./serve.mjs";

const server = await serve(0);
const browser = await chromium.launch({ channel: "chrome", args: ["--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage();
await page.goto(`http://127.0.0.1:${server.address().port}/test/page.html`);
await page.waitForFunction(() => "woodnote" in window);
const cdp = await page.context().newCDPSession(page);

const measure = () =>
  page.evaluate(async () => {
    const { playSound, prepareSound, SOUND_NAMES, stopSounds } = window.woodnote;
    let nodes = 0;
    const proto = BaseAudioContext.prototype;
    for (const name of Object.getOwnPropertyNames(proto).filter((n) => n.startsWith("create"))) {
      const make = proto[name];
      proto[name] = function (...args) {
        if (!(this instanceof OfflineAudioContext)) nodes++;
        return make.apply(this, args);
      };
    }
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    playSound("tap", { force: true });
    await wait(300);
    const out = {};
    for (const name of SOUND_NAMES) {
      const times = [];
      let built = 0;
      for (let i = 0; i < 25; i++) {
        // Each sound is cut short to keep this quick, and the next starts on a fresh engine, built
        // here so that neither its nodes nor its time are counted against the sound.
        stopSounds();
        prepareSound(true);
        nodes = 0;
        const start = performance.now();
        playSound(name, { force: true, volume: 0 });
        times.push(performance.now() - start);
        built = nodes;
        await wait(45);
      }
      out[name] = { nodes: built, ms: times.reduce((a, b) => a + b) / times.length };
    }
    return out;
  });

const fast = await measure();
await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
const slow = await measure();
await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });

// The audio thread: ten seconds of someone tapping ten times a second, rendered offline as fast as this
// machine can, so the time it takes is the share of one core the same taps would use as they play.
const load = await page.evaluate(async () => {
  const { defineSound, renderSound } = window.woodnote;
  const share = async (name) => {
    let best = Infinity;
    for (let i = 0; i < 3; i++) {
      const start = performance.now();
      await renderSound(name, {}, 10);
      best = Math.min(best, performance.now() - start);
    }
    return best / 10_000;
  };
  const taps = defineSound("perf-taps", {
    play: ({ air, blip, drift }) => {
      for (let i = 0; i < 100; i++) {
        air(2300 * drift(0.1), { at: i / 10 });
        blip(1250, { at: i / 10, decay: 0.022 });
      }
    },
  });
  const notes = defineSound("perf-notes", {
    play: ({ mallet, note }) => {
      for (let i = 0; i < 100; i++) mallet(note(5 + (i % 5)), { at: i / 10 });
    },
  });
  return { taps: await share(taps), notes: await share(notes) };
});
await browser.close();
server.close();

const names = Object.keys(fast);
const lines = ["| Sound | Audio nodes | playSound, this machine | playSound, CPU slowed 4x |", "| --- | --- | --- | --- |"];
for (const name of names) {
  lines.push(`| ${name} | ${fast[name].nodes} | ${fast[name].ms.toFixed(3)} ms | ${slow[name].ms.toFixed(3)} ms |`);
}
const worst = names.reduce((a, b) => (slow[a].ms > slow[b].ms ? a : b));
const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
console.log(lines.join("\n"));
console.log(
  `\nMedian across sounds: ${median(names.map((n) => fast[n].ms)).toFixed(3)} ms here, ${median(names.map((n) => slow[n].ms)).toFixed(3)} ms slowed 4x; slowest: ${worst}, ${slow[worst].ms.toFixed(2)} ms slowed.`
);
const percent = (share) => `${(share * 100).toFixed(1)}%`;
console.log(
  `Audio thread, while someone taps ten times a second: ${percent(load.taps)} of one core for taps, ${percent(load.notes)} for marimba notes. With nothing played for 30 seconds, audio is suspended and costs nothing.`
);
