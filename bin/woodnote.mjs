#!/usr/bin/env node
// woodnote export: every sound as a WAV file, for apps, games and video that can't run Web Audio.
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const HELP = `Usage: woodnote export [sound ...] [options]

Writes sounds as WAV files, as loud as a page plays them. With no sounds named,
it writes every one; select, slide and page-in get a file for each of their notes.

Options:
  --kit <name>      wood (default), glass, felt or chip
  --key <name>      the key, such as D (default), F# or Bb
  --scale <name>    major (default), minor or suspended
  --out <folder>    where the files go (default: woodnote-sounds)
  --rate <hertz>    samples per second (default: 48000)
  --bits <depth>    16 (default), 24, or 32 for floating point
  --normalize       raise every file by the same amount, so the loudest peaks at -1 dBFS
  --seed <number>   write the same files every time (without it, each export differs a little)
  --import <file>   load a module first, such as one that calls defineSound
  -h, --help        show this

Rendering needs node-web-audio-api: npm i -D node-web-audio-api`;

function fail(message) {
  console.error(`woodnote: ${message}`);
  process.exit(1);
}

let args;
try {
  args = parseArgs({
    allowPositionals: true,
    options: {
      kit: { type: "string", default: "wood" },
      key: { type: "string", default: "D" },
      scale: { type: "string", default: "major" },
      out: { type: "string", default: "woodnote-sounds" },
      rate: { type: "string", default: "48000" },
      bits: { type: "string", default: "16" },
      normalize: { type: "boolean", default: false },
      seed: { type: "string" },
      import: { type: "string", multiple: true, default: [] },
      help: { type: "boolean", short: "h", default: false },
    },
  });
} catch (error) {
  fail(`${error.message}\n\n${HELP}`);
}
const { values: options, positionals } = args;
const [command, ...asked] = positionals;
if (options.help || command === undefined) {
  console.log(HELP);
  process.exit(0);
}
if (command !== "export") fail(`there is no command "${command}".\n\n${HELP}`);

// Node has no Web Audio of its own. node-web-audio-api renders these sounds as Chrome does once its
// limiter has settled, which is how a page plays them.
let audio;
try {
  audio = await import("node-web-audio-api");
} catch (error) {
  const missing = error?.code === "ERR_MODULE_NOT_FOUND" && String(error.message).includes("'node-web-audio-api'");
  if (missing) {
    fail(
      "exporting renders with node-web-audio-api, which isn't installed.\n" +
        "Install it beside woodnote with: npm i -D node-web-audio-api\n" +
        "or run once without installing: npx -p woodnote -p node-web-audio-api woodnote export"
    );
  }
  // Installed, but its native part couldn't load: on Linux, most likely a missing system library.
  fail(
    `node-web-audio-api is installed but couldn't load: ${error?.message ?? error}` +
      (process.platform === "linux"
        ? "\nOn Linux it needs PipeWire's and ALSA's libraries, which a desktop has. On a server or in CI,\n" +
          "install them; on Ubuntu 24.04: sudo apt-get install libpipewire-0.3-0t64 libasound2t64"
        : "")
  );
}
globalThis.OfflineAudioContext = audio.OfflineAudioContext;

const woodnote = await import("../dist/index.js");
const { definedSounds } = await import("../dist/define.js");
const { STEPS, renderForFile } = await import("../dist/export.js");

const oneOf = (what, value, allowed) => {
  if (!allowed.includes(value)) fail(`there is no ${what} "${value}". Use one of: ${allowed.join(", ")}.`);
  return value;
};
const kit = oneOf("kit", options.kit, woodnote.KIT_NAMES);
const key = oneOf("key", options.key, woodnote.KEY_NAMES);
const scale = oneOf("scale", options.scale, woodnote.SCALE_NAMES);
const bitDepth = Number(oneOf("bit depth", options.bits, ["16", "24", "32"]));
const rate = Number(options.rate);
if (!Number.isInteger(rate) || rate < 8000 || rate > 192000) fail(`--rate takes samples per second from 8000 to 192000, not "${options.rate}".`);
const seed = options.seed === undefined ? undefined : Number(options.seed);
if (seed !== undefined && !Number.isInteger(seed)) fail(`--seed takes a whole number, not "${options.seed}".`);
woodnote.configureSound({ storageKey: null, kit, key, scale });

for (const file of options.import) {
  try {
    await import(pathToFileURL(resolve(file)).href);
  } catch (error) {
    fail(`couldn't load ${file}: ${error.message}`);
  }
}

const exists = (name) => woodnote.isSoundName(name) || definedSounds.has(name);
const unknown = asked.filter((name) => !exists(name));
if (unknown.length > 0) {
  fail(`there is no sound called ${unknown.map((name) => `"${name}"`).join(", ")}. Built-in sounds are: ${woodnote.SOUND_NAMES.join(", ")}.`);
}
const names = asked.length > 0 ? [...new Set(asked)] : [...new Set([...woodnote.SOUND_NAMES, ...definedSounds.keys()])];

// A file name that works everywhere, whatever a defined sound was called.
const safe = (name) => name.replace(/[^\w.-]+/g, "-");
const files = names.flatMap((name) =>
  STEPS[name]
    ? Array.from({ length: STEPS[name] }, (_, step) => ({ name, step, file: `${safe(name)}-${step}.wav` }))
    : [{ name, step: 0, file: `${safe(name)}.wav` }]
);

const rendered = [];
for (const { name, step, file } of files) rendered.push({ file, audio: await renderForFile(name, step, rate, seed) });

let gain = 1;
if (options.normalize) {
  let peak = 0;
  for (const { audio } of rendered) {
    for (let c = 0; c < audio.numberOfChannels; c++) {
      for (const sample of audio.getChannelData(c)) peak = Math.max(peak, Math.abs(sample));
    }
  }
  if (peak > 0) gain = 10 ** (-1 / 20) / peak;
}

await mkdir(options.out, { recursive: true });
for (const { file, audio } of rendered) {
  await writeFile(join(options.out, file), woodnote.encodeWav(audio, { bitDepth, gain, seed }));
}

const raised = options.normalize ? `, raised ${(20 * Math.log10(gain)).toFixed(1)} dB` : "";
console.log(
  `Wrote ${rendered.length} ${rendered.length === 1 ? "file" : "files"} to ${options.out} ` +
    `(${kit}, ${key} ${scale}, ${rate / 1000} kHz, ${bitDepth === 32 ? "32-bit float" : `${bitDepth}-bit`}${raised}).`
);
