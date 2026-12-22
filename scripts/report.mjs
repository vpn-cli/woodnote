// Measures every sound in every kit in Chrome, through the review page, and prints a report in
// Markdown: loudness, peak, length, how soon each starts, clicks, brightness, and the pairs of sounds
// that measure alike. Run with npm run report; npm run review opens the page itself, to listen.
import { chromium } from "playwright-core";
import { serve } from "./serve.mjs";

const server = await serve(0);
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
await page.goto(`http://127.0.0.1:${server.address().port}/review/`);
await page.waitForFunction(() => window.reviewPairs, null, { timeout: 300_000 });
const { measured, pairs, kits } = await page.evaluate(() => {
  const strip = ({ spectrum, envelope, ...numbers }) => numbers;
  const measured = {};
  for (const [name, byKit] of Object.entries(window.reviewMeasured)) {
    measured[name] = Object.fromEntries(Object.entries(byKit).map(([kit, m]) => [kit, strip(m)]));
  }
  return { measured, pairs: window.reviewPairs, kits: Object.keys(Object.values(window.reviewMeasured)[0]) };
});
await browser.close();
server.close();

const names = Object.keys(measured);
const out = [];
out.push("# woodnote sound report", "");
out.push(`Every sound in every kit, rendered in Chrome with seed 1 (D major). Loudness is the RMS of the part within 40 dB of the peak; length runs to 60 dB under the peak; start is when it first reaches 40 dB under its peak.`, "");
out.push(`| Sound | ${kits.map((k) => `${k} loudness / peak / length`).join(" | ")} | start | brightness (wood) |`);
out.push(`| --- | ${kits.map(() => "---").join(" | ")} | --- | --- |`);
for (const name of names) {
  const row = kits.map((k) => {
    const m = measured[name][k];
    return `${m.loudnessDb.toFixed(1)} / ${m.peakDb.toFixed(1)} dB / ${m.seconds.toFixed(2)} s`;
  });
  const start = Math.max(...kits.map((k) => measured[name][k].onsetMs ?? 0));
  out.push(`| ${name} | ${row.join(" | ")} | ${start.toFixed(1)} ms | ${Math.round(measured[name].wood.centroidHz)} Hz |`);
}

const flags = [];
for (const name of names) {
  for (const kit of kits) {
    const m = measured[name][kit];
    if (m.broken) flags.push(`${kit} ${name}: ${m.broken} broken samples`);
    if (m.peakDb > -6) flags.push(`${kit} ${name}: peaks at ${m.peakDb.toFixed(1)} dBFS, near full scale`);
    // Chip's square and triangle waves have sharp corners by design, which read as clicks to the detector.
    if (m.clicks && kit !== "chip") flags.push(`${kit} ${name}: ${m.clicks} possible click${m.clicks > 1 ? "s" : ""}`);
    if ((m.onsetMs ?? 0) > 20) flags.push(`${kit} ${name}: starts ${m.onsetMs.toFixed(0)} ms after it is asked for`);
    if (Math.abs(m.dc) > 0.02) flags.push(`${kit} ${name}: an offset from zero of ${(m.dc * 100).toFixed(1)}% of its peak`);
  }
}
out.push("", "## Flags", "");
out.push(...(flags.length ? flags.map((f) => `- ${f}`) : ["None: no broken samples, nothing near full scale, no clicks, nothing slow to start."]));

// Pairs made as mirror images of each other, which are meant to sound related.
const MIRRORS = new Set(
  ["next prev", "open close", "expand collapse", "delete undo", "play pause", "select deselect", "theme-dark theme-light", "grab drop", "send receive", "sound-on sound-off"]
);
const mirrored = ({ x, y }) => MIRRORS.has(`${x} ${y}`) || MIRRORS.has(`${y} ${x}`);
out.push("", "## Sounds that measure alike", "");
out.push(
  "Likeness multiplies how alike two sounds' spectra (in sixth-octave bands) and shapes in time are; 1 is the same. The closest pairs in each kit that weren't made as mirror images of each other, worth hearing side by side:",
  ""
);
out.push("| Kit | Pair | Likeness |", "| --- | --- | --- |");
for (const kit of kits) {
  for (const { x, y, score } of pairs.filter((p) => p.kit === kit && !mirrored(p)).slice(0, 8)) {
    out.push(`| ${kit} | ${x} · ${y} | ${score.toFixed(3)} |`);
  }
}
const mirrors = pairs.filter(mirrored);
out.push("", `Mirror pairs, which are meant to sound related (direction, which this doesn't measure, tells them apart): ${[...new Set(mirrors.map(({ x, y }) => `${x} · ${y}`))].join(", ") || "none"}.`);
if (errors.length) out.push("", "## Page errors", "", ...errors.map((e) => `- ${e}`));
console.log(out.join("\n"));
