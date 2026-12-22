// Every tuned sound asks for a note by its place in the scale, so changing the key or the scale
// moves all of them together and they keep agreeing.
import type { KeyName, ScaleName } from "./settings.js";

const D4 = 293.66;

const SEMITONES: Record<KeyName, number> = {
  C: 0,
  "C#": 1,
  Db: 1,
  D: 2,
  "D#": 3,
  Eb: 3,
  E: 4,
  F: 5,
  "F#": 6,
  Gb: 6,
  G: 7,
  "G#": 8,
  Ab: 8,
  A: 9,
  "A#": 10,
  Bb: 10,
  B: 11,
};

/** Each scale's five notes, in semitones above its root. */
export const SCALES: Record<ScaleName, readonly number[]> = {
  major: [0, 2, 4, 7, 9],
  minor: [0, 3, 5, 7, 10],
  suspended: [0, 2, 5, 7, 10],
};

/**
 * Two falling notes just above the root, both outside the scale, for `error`: the one sound that is
 * meant not to resolve. In D major they are F and E♭, as they always were.
 */
const OFF_KEY: Record<ScaleName, readonly [number, number]> = {
  major: [3, 1],
  minor: [2, 1],
  suspended: [3, 1],
};

export interface Tuning {
  key: KeyName;
  scale: ScaleName;
}

// The key and scale of the sound being laid out. A sound is laid out all at once, inside `inTuning`,
// so each woodnote's sounds are in its own key.
let tuning: Tuning = { key: "D", scale: "major" };

/** Runs `make` with every note in `key` and `scale`. */
export function inTuning<T>(next: Tuning, make: () => T): T {
  const before = tuning;
  tuning = next;
  try {
    return make();
  } finally {
    tuning = before;
  }
}

/**
 * How far the key's root sits from D, in semitones, from -6 to 5: every key stays within half an
 * octave of the register the sounds were written in.
 */
export function keyOffset(key: KeyName) {
  const from = SEMITONES[key] - SEMITONES.D;
  return ((((from + 6) % 12) + 12) % 12) - 6;
}

/** The root of the key, near D4. */
export function root() {
  return D4 * Math.pow(2, keyOffset(tuning.key) / 12);
}

/** The nth note of the scale counted from the root: 5 is an octave up, -5 an octave down. */
export function note(n: number) {
  const degrees = SCALES[tuning.scale];
  const octave = Math.floor(n / 5);
  const degree = ((n % 5) + 5) % 5;
  return root() * Math.pow(2, octave + degrees[degree] / 12);
}

/** The first or second of the two notes `error` plays, outside the scale. */
export function offKey(which: 0 | 1) {
  return root() * Math.pow(2, OFF_KEY[tuning.scale][which] / 12);
}

/** Low notes sit to the left and high ones to the right, as if heard from the player's side. */
export function sideOf(freq: number) {
  return Math.max(-0.3, Math.min(0.3, Math.log2(freq / root()) * 0.2));
}
