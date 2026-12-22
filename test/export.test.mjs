// encodeWav byte by byte, and the woodnote export command end to end, rendering with node-web-audio-api.
import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { encodeWav } from "../dist/index.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const CLI = join(ROOT, "bin", "woodnote.mjs");

/** Reads a WAV file's format and samples, as numbers from -1 to 1. */
function readWav(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const text = (at) => String.fromCharCode(...bytes.subarray(at, at + 4));
  assert.equal(text(0), "RIFF");
  assert.equal(text(8), "WAVE");
  assert.equal(view.getUint32(4, true), bytes.length - 8);
  const format = view.getUint16(20, true);
  const channels = view.getUint16(22, true);
  const rate = view.getUint32(24, true);
  const bits = view.getUint16(34, true);
  assert.equal(view.getUint32(28, true), (rate * channels * bits) / 8, "byte rate");
  assert.equal(text(36), "data");
  const size = view.getUint32(40, true);
  assert.equal(size, bytes.length - 44);
  const width = bits / 8;
  const frames = size / (channels * width);
  const read = (at) => {
    if (bits === 32) return view.getFloat32(at, true);
    if (bits === 16) return view.getInt16(at, true) / 32767;
    const value = bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16);
    return ((value << 8) >> 8) / 8388607;
  };
  const samples = Array.from({ length: channels }, (_, c) =>
    Float64Array.from({ length: frames }, (_, i) => read(44 + (i * channels + c) * width))
  );
  return { format, channels, rate, bits, frames, samples };
}

const fake = (channels, rate = 8000) => ({
  numberOfChannels: channels.length,
  sampleRate: rate,
  length: channels[0].length,
  getChannelData: (c) => Float32Array.from(channels[c]),
});

test("encodeWav writes 16-bit PCM by default, dithered by at most one step", () => {
  const wav = readWav(encodeWav(fake([[0, 0.5, -0.5, 1], [0.25, -1, 0, 0]])));
  assert.deepEqual([wav.format, wav.channels, wav.rate, wav.bits, wav.frames], [1, 2, 8000, 16, 4]);
  const expected = [[0, 0.5, -0.5, 1], [0.25, -1, 0, 0]];
  for (let c = 0; c < 2; c++) {
    for (let i = 0; i < 4; i++) assert.ok(Math.abs(wav.samples[c][i] - expected[c][i]) <= 2 / 32767, `${c}:${i}`);
  }
});

test("encodeWav writes 24-bit PCM exactly, and 32-bit floating point", () => {
  const samples = [[0, 0.5, -0.25, 0.123456]];
  const pcm = readWav(encodeWav(fake(samples, 44100), { bitDepth: 24 }));
  assert.deepEqual([pcm.format, pcm.bits, pcm.rate, pcm.channels], [1, 24, 44100, 1]);
  samples[0].forEach((value, i) => assert.ok(Math.abs(pcm.samples[0][i] - value) < 1 / 8388607));
  const float = readWav(encodeWav(fake(samples), { bitDepth: 32 }));
  assert.deepEqual([float.format, float.bits], [3, 32]);
  samples[0].forEach((value, i) => assert.equal(float.samples[0][i], Math.fround(value)));
});

test("encodeWav applies gain, and PCM stays within full scale", () => {
  const wav = readWav(encodeWav(fake([[0.25, 0.75, -0.75]]), { bitDepth: 24, gain: 2 }));
  assert.ok(Math.abs(wav.samples[0][0] - 0.5) < 1e-6);
  assert.ok(Math.abs(wav.samples[0][1] - 1) < 1e-6);
  assert.ok(Math.abs(wav.samples[0][2] + 1) < 1e-6);
});

test("encodeWav refuses a bit depth it can't write", () => {
  assert.throws(() => encodeWav(fake([[0]]), { bitDepth: 8 }), /bitDepth is 16, 24 or 32/);
});

/** Runs the command; resolves with its exit code and output. */
const run = (args, cli = CLI) =>
  new Promise((resolve) => {
    execFile(process.execPath, [cli, ...args], { cwd: ROOT }, (error, stdout, stderr) =>
      resolve({ code: error ? error.code : 0, stdout, stderr })
    );
  });

const peakOf = (wav) => Math.max(...wav.samples.map((channel) => channel.reduce((most, s) => Math.max(most, Math.abs(s)), 0)));

test("woodnote export writes the sounds asked for, and a file for each note of select", async (t) => {
  const out = await mkdtemp(join(tmpdir(), "woodnote-"));
  t.after(() => rm(out, { recursive: true, force: true }));
  const { code, stdout } = await run(["export", "tap", "select", "--out", out, "--rate", "44100", "--bits", "24", "--kit", "glass"]);
  assert.equal(code, 0);
  assert.match(stdout, /Wrote 8 files .*\(glass, D major, 44\.1 kHz, 24-bit\)/);
  const files = (await readdir(out)).sort();
  assert.deepEqual(files, ["select-0.wav", "select-1.wav", "select-2.wav", "select-3.wav", "select-4.wav", "select-5.wav", "select-6.wav", "tap.wav"]);
  const tap = readWav(await readFile(join(out, "tap.wav")));
  assert.deepEqual([tap.format, tap.channels, tap.rate, tap.bits], [1, 2, 44100, 24]);
  const seconds = tap.frames / tap.rate;
  assert.ok(seconds > 0.05 && seconds < 3, `tap lasts ${seconds}s`);
  // It starts at the sound and fades to nothing.
  const peak = peakOf(tap);
  assert.ok(peak > 0.01 && peak < 1, `peak ${peak}`);
  const firstLoud = tap.samples[0].findIndex((s) => Math.abs(s) > peak / 10);
  assert.ok(firstLoud < tap.rate * 0.01, `the sound starts ${firstLoud} samples in`);
  assert.equal(tap.samples[0].at(-1), 0);
});

test("--seed writes the same files every time; without it, each export differs a little", async (t) => {
  const out = await mkdtemp(join(tmpdir(), "woodnote-"));
  t.after(() => rm(out, { recursive: true, force: true }));
  const exported = async (folder, ...more) => {
    const { code, stderr } = await run(["export", "tap", "success", "--out", join(out, folder), ...more]);
    assert.equal(code, 0, stderr);
    return Promise.all(["tap.wav", "success.wav"].map((file) => readFile(join(out, folder, file))));
  };
  const [first, again, other] = [await exported("a", "--seed", "7"), await exported("b", "--seed", "7"), await exported("c", "--seed", "8")];
  for (const i of [0, 1]) {
    assert.ok(first[i].equals(again[i]), "the same seed wrote different files");
    assert.ok(!first[i].equals(other[i]), "another seed wrote the same file");
  }
  const [loose, looser] = [await exported("d"), await exported("e")];
  assert.ok(!loose[0].equals(looser[0]), "two exports without a seed were the same");
});

test("encodeWav with a seed dithers the same way each time", () => {
  const audio = { numberOfChannels: 1, sampleRate: 8000, length: 64, getChannelData: () => new Float32Array(64).fill(0.001) };
  assert.deepEqual(encodeWav(audio, { seed: 3 }), encodeWav(audio, { seed: 3 }));
  assert.notDeepEqual(encodeWav(audio, { seed: 3 }), encodeWav(audio, { seed: 4 }));
});

test("--normalize raises every file by the same amount, the loudest to -1 dBFS", async (t) => {
  const plain = await mkdtemp(join(tmpdir(), "woodnote-"));
  const raised = await mkdtemp(join(tmpdir(), "woodnote-"));
  t.after(() => Promise.all([plain, raised].map((dir) => rm(dir, { recursive: true, force: true }))));
  assert.equal((await run(["export", "notice", "landing", "--out", plain, "--bits", "32"])).code, 0);
  const { code, stdout } = await run(["export", "notice", "landing", "--out", raised, "--bits", "32", "--normalize"]);
  assert.equal(code, 0);
  const gain = Number(stdout.match(/raised (\d+\.\d) dB/)?.[1]);
  assert.ok(gain > 0, stdout);
  const peaks = {};
  for (const dir of [plain, raised]) {
    for (const name of ["notice", "landing"]) peaks[`${dir === raised}-${name}`] = peakOf(readWav(await readFile(join(dir, `${name}.wav`))));
  }
  assert.ok(Math.abs(20 * Math.log10(peaks["true-landing"]) + 1) < 0.01, `landing peaks at ${20 * Math.log10(peaks["true-landing"])} dBFS`);
  // Each render drifts a little, so the two sounds keep their balance to within a few dB, not exactly.
  const before = 20 * Math.log10(peaks["false-landing"] / peaks["false-notice"]);
  const after = 20 * Math.log10(peaks["true-landing"] / peaks["true-notice"]);
  assert.ok(Math.abs(before - after) < 3, `balance moved from ${before.toFixed(1)} to ${after.toFixed(1)} dB`);
  const noticeRose = 20 * Math.log10(peaks["true-notice"] / peaks["false-notice"]);
  assert.ok(Math.abs(noticeRose - gain) < 3, `notice rose ${noticeRose.toFixed(1)} dB of ${gain}`);
});

test("--import loads sounds defined with defineSound, and exports them", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "woodnote-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const module = join(dir, "sounds.mjs");
  const woodnote = pathToFileURL(join(ROOT, "dist", "index.js")).href;
  await writeFile(
    module,
    `import { defineSound } from ${JSON.stringify(woodnote)};\n` +
      `defineSound("coin jar", { play: ({ chime, note }) => chime(note(10)) });\n`
  );
  const { code, stdout } = await run(["export", "coin jar", "--import", module, "--out", join(dir, "out")]);
  assert.equal(code, 0, stdout);
  assert.deepEqual(await readdir(join(dir, "out")), ["coin-jar.wav"]);
  assert.ok(peakOf(readWav(await readFile(join(dir, "out", "coin-jar.wav")))) > 0.005);
});

test("woodnote export names what's wrong: a sound, a kit or a rate it doesn't know", async () => {
  const sound = await run(["export", "tap", "nope"]);
  assert.equal(sound.code, 1);
  assert.match(sound.stderr, /no sound called "nope"/);
  const kit = await run(["export", "--kit", "brass"]);
  assert.equal(kit.code, 1);
  assert.match(kit.stderr, /no kit "brass". Use one of: wood, glass, felt, chip/);
  const rate = await run(["export", "--rate", "fast"]);
  assert.equal(rate.code, 1);
  assert.match(rate.stderr, /--rate takes samples per second/);
  const command = await run(["play"]);
  assert.equal(command.code, 1);
  assert.match(command.stderr, /no command "play"/);
});

test("woodnote with no command shows how to use it", async () => {
  const { code, stdout } = await run([]);
  assert.equal(code, 0);
  assert.match(stdout, /^Usage: woodnote export/);
});

test("without node-web-audio-api, woodnote export says how to get it", async (t) => {
  // A copy of the package where nothing can be found: no node_modules above it.
  const dir = await mkdtemp(join(tmpdir(), "woodnote-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await cp(join(ROOT, "bin"), join(dir, "bin"), { recursive: true });
  await cp(join(ROOT, "dist"), join(dir, "dist"), { recursive: true });
  await writeFile(join(dir, "package.json"), JSON.stringify({ type: "module" }));
  const { code, stderr } = await run(["export"], join(dir, "bin", "woodnote.mjs"));
  assert.equal(code, 1);
  assert.match(stderr, /node-web-audio-api, which isn't installed/);
  assert.match(stderr, /npm i -D node-web-audio-api/);
});

test("when node-web-audio-api is installed but can't load, woodnote export says why", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "woodnote-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await cp(join(ROOT, "bin"), join(dir, "bin"), { recursive: true });
  await cp(join(ROOT, "dist"), join(dir, "dist"), { recursive: true });
  await writeFile(join(dir, "package.json"), JSON.stringify({ type: "module" }));
  // A stand-in whose native part fails as it does on a Linux machine without PipeWire.
  const fake = join(dir, "node_modules", "node-web-audio-api");
  await mkdir(fake, { recursive: true });
  await writeFile(join(fake, "package.json"), JSON.stringify({ name: "node-web-audio-api", type: "module", main: "index.js" }));
  await writeFile(join(fake, "index.js"), 'throw new Error("libpipewire-0.3.so.0: cannot open shared object file");\n');
  const { code, stderr } = await run(["export"], join(dir, "bin", "woodnote.mjs"));
  assert.equal(code, 1);
  assert.match(stderr, /node-web-audio-api is installed but couldn't load: libpipewire-0\.3\.so\.0/);
  assert.doesNotMatch(stderr, /isn't installed/);
});
