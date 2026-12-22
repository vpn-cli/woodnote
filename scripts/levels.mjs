// Renders every sound in every kit in Chrome and prints its loudness (RMS over the part that sounds)
// and peak, in dBFS, with how far each kit sits from wood. Run after `npm run build`.
import { chromium } from "playwright-core";
import { serve } from "./serve.mjs";
const server = await serve(0);
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage();
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/test/page.html`);
await page.waitForFunction(() => "woodnote" in window);
const out = await page.evaluate(async () => {
  const w = window.woodnote; const res = {};
  for (const kit of w.KIT_NAMES) {
    w.configureSound({ kit });
    res[kit] = {};
    for (const name of w.SOUND_NAMES) {
      const b = await w.renderSound(name, { step: 2 }, name === "landing" ? 8 : 3);
      let peak = 0, sum = 0, n = 0, bad = 0;
      for (let c = 0; c < b.numberOfChannels; c++) for (const s of b.getChannelData(c)) { if (!Number.isFinite(s)) { bad++; continue; } peak = Math.max(peak, Math.abs(s)); sum += s * s; n++; }
      // loudness over the part that sounds: RMS of samples within 40 dB of the peak
      let lsum = 0, ln = 0; const floor = peak / 100;
      for (let c = 0; c < b.numberOfChannels; c++) for (const s of b.getChannelData(c)) if (Math.abs(s) > floor) { lsum += s * s; ln++; }
      res[kit][name] = { peakDb: 20 * Math.log10(peak), rmsDb: 10 * Math.log10(lsum / Math.max(1, ln)), bad };
    }
  }
  w.configureSound({ kit: "wood" });
  return res;
});
await browser.close(); server.close();
const kits = Object.keys(out); const names = Object.keys(out.wood);
console.log("sound".padEnd(12) + kits.map((k) => k.padStart(14)).join(""));
for (const n of names) console.log(n.padEnd(12) + kits.map((k) => `${out[k][n].rmsDb.toFixed(1)}/${out[k][n].peakDb.toFixed(1)}`.padStart(14)).join(""));
for (const k of kits) { const d = names.map((n) => out[k][n].rmsDb - out.wood[n].rmsDb); console.log(`${k}: mean ${(d.reduce((a, b) => a + b) / d.length).toFixed(1)} dB vs wood, min ${Math.min(...d).toFixed(1)}, max ${Math.max(...d).toFixed(1)}; max peak ${Math.max(...names.map((n) => out[k][n].peakDb)).toFixed(1)} dBFS; bad ${names.reduce((a, n) => a + out[k][n].bad, 0)}`); }
console.log("page errors:", errors);
