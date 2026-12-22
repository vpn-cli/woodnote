import test from "node:test";
import assert from "node:assert/strict";
import { configureSound, getSoundConfig, KEY_NAMES, SCALE_NAMES, KIT_NAMES } from "../dist/index.js";
import { inTuning, keyOffset, note, offKey, root, SCALES } from "../dist/tuning.js";

const close = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 0.01, `${message}: ${actual} vs ${expected}`);
const semitonesAbove = (freq, base) => Math.round(12 * Math.log2(freq / base));

test("by default the sounds are wood, in D major pentatonic, as they always were", () => {
  assert.deepEqual(
    { kit: getSoundConfig().kit, key: getSoundConfig().key, scale: getSoundConfig().scale },
    { kit: "wood", key: "D", scale: "major" }
  );
  close(note(0), 293.66, "D4");
  close(note(5), 587.32, "D5");
  close(note(-5), 146.83, "D3");
  close(note(3), 440.0, "A4");
  close(offKey(0), 349.23, "error's first note, F4");
  close(offKey(1), 311.13, "error's second note, E♭4");
});

test("every key's root stays within half an octave of D", () => {
  for (const key of KEY_NAMES) {
    const offset = keyOffset(key);
    assert.ok(offset >= -6 && offset <= 5, `${key}: ${offset}`);
  }
  assert.equal(keyOffset("D"), 0);
  assert.equal(keyOffset("A"), -5);
  assert.equal(keyOffset("E"), 2);
  assert.equal(keyOffset("C#"), keyOffset("Db"));
});

test("a key moves every note together", () => {
  inTuning({ key: "A", scale: "major" }, () => {
    close(root(), 220.0, "A3");
    close(note(5), 440.0, "A4");
  });
  inTuning({ key: "C", scale: "major" }, () => close(root(), 261.63, "C4"));
  close(root(), 293.66, "back in D outside it");
});

test("each scale is five notes, and its notes are the ones it names", () => {
  for (const scale of SCALE_NAMES) {
    inTuning({ key: "D", scale }, () => {
      assert.equal(SCALES[scale].length, 5);
      const heard = [0, 1, 2, 3, 4].map((n) => semitonesAbove(note(n), root()));
      assert.deepEqual(heard, [...SCALES[scale]], scale);
      close(note(5), root() * 2, `${scale} octave`);
    });
  }
});

test("in every scale, error's two notes fall, just above the root and outside the scale", () => {
  for (const scale of SCALE_NAMES) {
    inTuning({ key: "D", scale }, () => {
      const first = semitonesAbove(offKey(0), root());
      const second = semitonesAbove(offKey(1), root());
      assert.ok(!SCALES[scale].includes(first), `${scale}: ${first} is in the scale`);
      assert.ok(!SCALES[scale].includes(second), `${scale}: ${second} is in the scale`);
      assert.ok(first > second && second > 0 && first < 5, `${scale}: ${first}, then ${second}`);
    });
  }
});

test("an unknown kit, key or scale is reported and the current one kept", () => {
  const warnings = [];
  const warn = console.warn;
  console.warn = (message) => warnings.push(message);
  try {
    configureSound({ kit: "brass", key: "H", scale: "blues" });
  } finally {
    console.warn = warn;
  }
  const { kit, key, scale } = getSoundConfig();
  assert.deepEqual({ kit, key, scale }, { kit: "wood", key: "D", scale: "major" });
  assert.equal(warnings.length, 3);
  assert.match(warnings[0], /kit "brass".*wood, glass, felt, chip/);
});

test("a valid kit, key and scale are taken", () => {
  for (const kit of KIT_NAMES) {
    configureSound({ kit });
    assert.equal(getSoundConfig().kit, kit);
  }
  configureSound({ kit: "wood" });
});
