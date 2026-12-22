// Interface sounds, synthesised with the Web Audio API so there are no files to load.
//
// Every tuned sound comes from one pentatonic scale (tuning.ts; D major unless configured), so any
// two of them, together or one after the other, agree. Each recipe names an instrument (a mallet, a
// tine, a marimba) and the kit in use (kits.ts) decides how it sounds. Movement is filtered air, and
// everything plays in one room, so a whole interface sounds like a single instrument.

import { definedSounds, toolsFor, type DefinedSound } from "./define.js";
import { KITS } from "./kits.js";
import { getSoundConfig, isSoundEnabled, onSoundChange, onVolumeChange, setSoundEnabled } from "./settings.js";
import { MASTER, air, blip, buildEngine, drift, random, seeded, swish, voice, type Engine, type Light } from "./synth.js";
import { note, offKey } from "./tuning.js";

export const SOUND_NAMES = [
  "tap", // any press: a soft wooden tick
  "hover", // the mouse moving onto something pressable, only when asked for: the faintest brush of air
  "select", // one option of several: a note that climbs with the option's place
  "deselect",
  "slide", // a slider's value moving: a short, quiet note that climbs with it
  "expand",
  "collapse",
  "open", // something lifting off the page, like a picture opening
  "close",
  "next",
  "prev",
  "play",
  "pause",
  "page-out", // leaving a page: air rising over a low chord
  "page-in", // arriving on a page: two tines, a different pair for each step
  "theme-dark",
  "theme-light",
  "sound-on",
  "sound-off",
  "success",
  "copy",
  "send", // something leaving: air rushing up and away, a note and a far tine
  "receive", // something arriving: two tines falling into place
  "notice",
  "warning", // something to check before going on: one note twice, still in the key
  "error",
  "grab",
  "drop",
  "delete", // something removed: a dry crumple and two notes dropping a fifth
  "undo", // delete backwards: air rising and the same two notes climbing
  "key",
  "key-miss",
  "key-space",
  "key-back",
  "complete",
  "record",
  "added", // something lands in a list: a marimba run that lands at 0.65s
  "like", // a small pop, two notes together and a tine above them
  "landing", // a first arrival: a slow marimba phrase over a deep bass, about five seconds
] as const;

export type SoundName = (typeof SOUND_NAMES)[number];

/**
 * The names of your own sounds, for TypeScript. Add them by declaration merging, and `playSound("coin")`
 * and `data-sound="coin"` are checked like the built-in names:
 *
 * ```ts
 * declare module "woodnote" {
 *   interface CustomSounds {
 *     coin: true;
 *   }
 * }
 * ```
 */
export interface CustomSounds {}

/** Any sound that can be played: a built-in one, one named in `CustomSounds`, or one `defineSound` returned. */
export type PlayableSound = SoundName | DefinedSound | Extract<keyof CustomSounds, string>;

export interface SoundOptions {
  /** Where it happened across the screen, from 0 at the left edge to 1 at the right. */
  x?: number;
  /** Its place in a row of options or pages, which picks the note. */
  step?: number;
  /** Play even with sounds turned off, for something the visitor asked to hear. */
  force?: boolean;
  /** How loud, from 0 to 1, as a share of how loud it usually plays. Default 1. */
  volume?: number;
  /**
   * If the browser is still holding audio, how long the sound may wait for the visitor's first press, in
   * milliseconds, before it is dropped. Default 500. A sound for the page arriving can wait longer.
   */
  waitMs?: number;
}

export function isSoundName(value: string): value is SoundName {
  return (SOUND_NAMES as readonly string[]).includes(value);
}

/** Whether a sound by this name can be played: a built-in one, or one defined. */
export function hasSound(name: string): name is PlayableSound {
  return definedSounds.has(name) || isSoundName(name);
}

const unknown = new Set<string>();

/** Whether `name` can be played; reported once if it can't, rather than breaking whatever played it. */
function known(name: string): name is PlayableSound {
  if (hasSound(name)) return true;
  if (!unknown.has(name)) {
    unknown.add(name);
    console.warn(`woodnote: there is no sound called ${JSON.stringify(name)}. Define it with defineSound, or use one of SOUND_NAMES.`);
  }
  return false;
}

/* Instruments: the kit in use decides what each one sounds like */

const mallet = (e: Engine, out: AudioNode, at: number, freq: number, level: number, decay?: number) =>
  e.kit.mallet(e, out, at, freq, level, decay);
const chime = (
  e: Engine,
  out: AudioNode,
  at: number,
  freq: number,
  level: number,
  decay?: number,
  ratio?: number,
  brightness?: number
) => e.kit.chime(e, out, at, freq, level, decay, ratio, brightness);
const marimba = (e: Engine, out: AudioNode, at: number, freq: number, level: number, pan?: number, linger?: number) =>
  e.kit.marimba(e, out, at, freq, level, pan, linger);
const bloom = (e: Engine, out: AudioNode, at: number, freq: number, level: number, length: number) =>
  e.kit.bloom(e, out, at, freq, level, length);
const glow = (e: Engine, out: AudioNode, at: number, freqs: number[], light: Light) => e.kit.glow(e, out, at, freqs, light);

/** A touch late or early and a touch soft or firm, the way a player's hands are. */
const human = (at: number, level: number): [number, number] => [at + (random() - 0.5) * 0.016, level * drift(0.06)];

/** The two clicks of a lamp's pull cord: down, and back up. */
function pullCord(e: Engine, out: AudioNode, at: number) {
  air(e, out, at, 2800, 3, 0.012, 0.32);
  air(e, out, at + 0.055, 1800, 3, 0.016, 0.26);
}

/* Sounds */

interface Recipe {
  /** How much of it goes to the room. */
  room: number;
  play: (e: Engine, out: AudioNode, at: number, step: number) => void;
}

const RECIPES: Record<SoundName, Recipe> = {
  tap: {
    room: 0.05,
    play: (e, out, at) => {
      air(e, out, at, 2300 * drift(0.1), 2.6, 0.016, 0.34 * drift(0.12));
      blip(e, out, at, 1250 * drift(0.05), 0.028, 0.022, 760);
    },
  },
  hover: {
    room: 0.02,
    play: (e, out, at) => {
      air(e, out, at, 4200 * drift(0.08), 3, 0.01, 0.16 * drift(0.1));
    },
  },
  select: {
    room: 0.14,
    play: (e, out, at, step) => {
      air(e, out, at, 2600, 2.6, 0.012, 0.2);
      mallet(e, out, at + 0.004, note(5 + (step % 7)), 0.12, 0.42);
    },
  },
  deselect: {
    room: 0.1,
    play: (e, out, at) => {
      air(e, out, at, 2200, 2.6, 0.012, 0.18);
      mallet(e, out, at + 0.004, note(2), 0.09, 0.24);
    },
  },
  slide: {
    room: 0.04,
    // step runs from 0 at the slider's lowest value to 10 at its highest: two octaves.
    play: (e, out, at, step) => {
      mallet(e, out, at, note(2 + Math.min(10, step)), 0.045, 0.09);
    },
  },
  expand: {
    room: 0.12,
    play: (e, out, at) => {
      swish(e, out, at, { from: 700, to: 2800, length: 0.16, level: 0.07, q: 0.9, peak: 0.6 });
      mallet(e, out, at + 0.05, note(8), 0.07, 0.32);
    },
  },
  collapse: {
    room: 0.1,
    play: (e, out, at) => {
      swish(e, out, at, { from: 2600, to: 650, length: 0.14, level: 0.06, q: 0.9, peak: 0.35 });
      mallet(e, out, at + 0.035, note(5), 0.06, 0.26);
    },
  },
  open: {
    room: 0.24,
    play: (e, out, at) => {
      swish(e, out, at, { from: 420, to: 2600, length: 0.34, level: 0.08, q: 0.7, peak: 0.6 });
      mallet(e, out, at + 0.06, note(0), 0.1, 0.7);
      chime(e, out, at + 0.12, note(10), 0.035, 1.3);
    },
  },
  close: {
    room: 0.16,
    play: (e, out, at) => {
      swish(e, out, at, { from: 2400, to: 420, length: 0.28, level: 0.07, q: 0.7, peak: 0.3 });
      mallet(e, out, at + 0.1, note(3), 0.07, 0.35);
      mallet(e, out, at + 0.17, note(0), 0.08, 0.5);
    },
  },
  next: {
    room: 0.1,
    play: (e, out, at) => {
      swish(e, out, at, { from: 900, to: 2600, length: 0.16, level: 0.06, pan: [-0.4, 0.45] });
      mallet(e, out, at + 0.05, note(7), 0.07, 0.28);
    },
  },
  prev: {
    room: 0.1,
    play: (e, out, at) => {
      swish(e, out, at, { from: 2600, to: 900, length: 0.16, level: 0.06, pan: [0.4, -0.45] });
      mallet(e, out, at + 0.05, note(6), 0.07, 0.28);
    },
  },
  play: {
    room: 0.14,
    play: (e, out, at) => {
      mallet(e, out, at, note(3), 0.09, 0.3);
      mallet(e, out, at + 0.07, note(5), 0.1, 0.45);
    },
  },
  pause: {
    room: 0.1,
    play: (e, out, at) => {
      mallet(e, out, at, note(5), 0.08, 0.22);
      mallet(e, out, at + 0.06, note(3), 0.07, 0.32);
    },
  },
  "page-out": {
    room: 0.2,
    play: (e, out, at) => {
      swish(e, out, at, { from: 220, to: 1400, length: 0.62, level: 0.11, q: 0.55, peak: 0.7 });
      glow(e, out, at, [note(-5), note(-2)], { length: 0.7, level: 0.022, from: 260, to: 900, peak: 0.75 });
    },
  },
  "page-in": {
    room: 0.32,
    play: (e, out, at, step) => {
      swish(e, out, at, { from: 1500, to: 300, length: 0.72, level: 0.06, q: 0.55, peak: 0.22 });
      const root = 5 + (step % 5);
      chime(e, out, at + 0.14, note(root), 0.04, 1.4);
      chime(e, out, at + 0.21, note(root + 2), 0.032, 1.5);
    },
  },
  "theme-dark": {
    room: 0.26,
    play: (e, out, at) => {
      pullCord(e, out, at);
      mallet(e, out, at + 0.04, note(8), 0.09, 0.5);
      mallet(e, out, at + 0.12, note(7), 0.08, 0.55);
      mallet(e, out, at + 0.2, note(5), 0.09, 0.9);
      glow(e, out, at + 0.04, [note(-5), note(-2)], { length: 1.1, level: 0.02, from: 1400, to: 200, peak: 0.15 });
    },
  },
  "theme-light": {
    room: 0.26,
    play: (e, out, at) => {
      pullCord(e, out, at);
      mallet(e, out, at + 0.04, note(5), 0.08, 0.45);
      mallet(e, out, at + 0.11, note(7), 0.08, 0.45);
      mallet(e, out, at + 0.18, note(8), 0.09, 0.55);
      chime(e, out, at + 0.26, note(10), 0.035, 1.4);
      glow(e, out, at + 0.04, [note(0), note(3)], { length: 1, level: 0.016, from: 240, to: 2600, peak: 0.45 });
    },
  },
  "sound-on": {
    room: 0.26,
    play: (e, out, at) => {
      chime(e, out, at, note(5), 0.045, 0.9);
      chime(e, out, at + 0.08, note(8), 0.045, 0.9);
      chime(e, out, at + 0.16, note(10), 0.055, 1.4);
    },
  },
  "sound-off": {
    room: 0.14,
    play: (e, out, at) => {
      mallet(e, out, at, note(8), 0.08, 0.24);
      mallet(e, out, at + 0.08, note(5), 0.07, 0.4);
    },
  },
  success: {
    room: 0.24,
    play: (e, out, at) => {
      chime(e, out, at, note(8), 0.045, 1);
      chime(e, out, at + 0.09, note(10), 0.055, 1.4);
    },
  },
  copy: {
    room: 0.22,
    play: (e, out, at) => {
      air(e, out, at, 3400, 3, 0.01, 0.22);
      chime(e, out, at + 0.01, note(12), 0.03, 0.7, 3.5, 1);
      chime(e, out, at + 0.07, note(13), 0.024, 0.8, 3.5, 1);
    },
  },
  send: {
    room: 0.16,
    play: (e, out, at) => {
      swish(e, out, at, { from: 500, to: 3000, length: 0.22, level: 0.065, q: 0.8, peak: 0.5, pan: [-0.1, 0.45] });
      mallet(e, out, at + 0.03, note(7), 0.065, 0.2);
      chime(e, out, at + 0.09, note(10), 0.03, 0.6);
    },
  },
  receive: {
    room: 0.24,
    play: (e, out, at) => {
      swish(e, out, at, { from: 2600, to: 900, length: 0.18, level: 0.035, q: 0.8, peak: 0.3, pan: [0.45, 0] });
      chime(e, out, at + 0.06, note(10), 0.04, 1);
      chime(e, out, at + 0.18, note(7), 0.048, 1.4);
    },
  },
  notice: {
    room: 0.14,
    play: (e, out, at) => {
      mallet(e, out, at, note(8), 0.07, 0.32);
    },
  },
  warning: {
    room: 0.12,
    // It doesn't move, where error falls out of the key: look, then carry on.
    play: (e, out, at) => {
      mallet(e, out, at, note(3), 0.08, 0.22);
      mallet(e, out, at + 0.13, note(3), 0.068, 0.32);
    },
  },
  error: {
    room: 0.1,
    play: (e, out, at) => {
      // Two notes outside the scale on purpose (F and E♭ in D major): the one sound that should not resolve.
      mallet(e, out, at, offKey(0), 0.09, 0.2);
      mallet(e, out, at + 0.11, offKey(1), 0.09, 0.4);
    },
  },
  grab: {
    room: 0.05,
    play: (e, out, at) => {
      air(e, out, at, 2000, 2.5, 0.01, 0.16);
      swish(e, out, at, { from: 1200, to: 3400, length: 0.09, level: 0.05, q: 1.1, peak: 0.4 });
    },
  },
  drop: {
    room: 0.08,
    play: (e, out, at) => {
      blip(e, out, at, 170, 0.1, 0.08, 105);
      air(e, out, at + 0.005, 900, 0.9, 0.05, 0.14);
    },
  },
  delete: {
    room: 0.1,
    play: (e, out, at) => {
      air(e, out, at, 1800, 1.2, 0.03, 0.18);
      swish(e, out, at, { from: 2200, to: 300, length: 0.24, level: 0.06, q: 0.7, peak: 0.25 });
      mallet(e, out, at + 0.02, note(4), 0.068, 0.16);
      mallet(e, out, at + 0.08, note(1), 0.064, 0.3);
    },
  },
  undo: {
    room: 0.12,
    // delete backwards: the air rises and moves left, and the same two notes climb back.
    play: (e, out, at) => {
      swish(e, out, at, { from: 300, to: 2200, length: 0.2, level: 0.055, q: 0.7, peak: 0.75, pan: [0.3, -0.3] });
      mallet(e, out, at + 0.08, note(1), 0.06, 0.16);
      mallet(e, out, at + 0.14, note(4), 0.068, 0.32);
    },
  },
  key: {
    room: 0.03,
    play: (e, out, at) => {
      air(e, out, at, 1500 * drift(0.15), 1.3, 0.02, 0.26 * drift(0.15));
      blip(e, out, at, 330 * drift(0.06), 0.045, 0.03, 190);
    },
  },
  "key-miss": {
    room: 0.03,
    play: (e, out, at) => {
      air(e, out, at, 700 * drift(0.1), 1, 0.028, 0.26);
      blip(e, out, at, 150, 0.08, 0.05, 95);
    },
  },
  "key-space": {
    room: 0.04,
    play: (e, out, at) => {
      air(e, out, at, 1000 * drift(0.1), 1.1, 0.03, 0.3);
      blip(e, out, at, 230, 0.06, 0.045, 130);
    },
  },
  "key-back": {
    room: 0.02,
    play: (e, out, at) => {
      air(e, out, at, 2800 * drift(0.1), 2, 0.012, 0.18);
    },
  },
  complete: {
    room: 0.26,
    play: (e, out, at) => {
      [5, 7, 8].forEach((n, i) => mallet(e, out, at + i * 0.07, note(n), 0.08, 0.5));
      chime(e, out, at + 0.21, note(10), 0.045, 1.3);
    },
  },
  added: {
    room: 0.34,
    // A marimba, for something flying into a list: a low note as it lifts off, a run while it
    // flies, a chord as it lands at 0.65s, and a tine as it settles.
    play: (e, out, at) => {
      mallet(e, out, at, note(0), 0.075, 0.7);
      [3, 5, 7].forEach((n, i) => mallet(e, out, at + 0.2 + i * 0.11, note(n), 0.055, 0.5));
      mallet(e, out, at + 0.65, note(-5), 0.06, 1.1);
      mallet(e, out, at + 0.65, note(5), 0.065, 1.1);
      mallet(e, out, at + 0.665, note(8), 0.045, 0.9);
      chime(e, out, at + 0.82, note(10), 0.03, 1.5);
    },
  },
  like: {
    room: 0.22,
    play: (e, out, at) => {
      blip(e, out, at, 420, 0.05, 0.05, 900);
      mallet(e, out, at + 0.02, note(7), 0.065, 0.4);
      mallet(e, out, at + 0.02, note(10), 0.05, 0.4);
      chime(e, out, at + 0.08, note(12), 0.03, 1.1);
    },
  },
  landing: {
    room: 0.32,
    // A deep D blooms and an open fifth, D and A, is rolled. From 0.63s an unhurried tune rises
    // A, D, E, F#, breathes up to A, falls F#, E and lands on a long D at 3.85s over a second, softer
    // bloom of bass. Every note rings on, so the tune hangs in the air as it goes.
    play: (e, bed, at) => {
      const bass = voice(e, 0, 0.05);
      bloom(e, bass, at, note(-10), 0.27, 5.5);
      marimba(e, bed, at, note(-10), 0.06, 0);
      const strike = (t: number, n: number, level: number, linger = 1) => {
        const [when, firm] = human(at + t, level);
        marimba(e, bed, when, note(n), firm, undefined, linger);
      };
      strike(0.06, -5, 0.075);
      strike(0.16, -2, 0.065);
      [
        [0.63, 3, 0.05],
        [1.03, 5, 0.058],
        [1.43, 6, 0.055],
        [1.83, 7, 0.062],
        [2.4, 8, 0.05],
        [2.82, 7, 0.054],
        [3.22, 6, 0.05],
      ].forEach(([t, n, level]) => strike(t, n, level));
      const home = 3.85;
      strike(home, 5, 0.068, 1.4);
      marimba(e, bed, at + home + 0.008, note(0), 0.048, undefined, 1.3);
      bloom(e, bass, at + home, note(-10), 0.16, 5);
    },
  },
  record: {
    room: 0.3,
    play: (e, out, at) => {
      [5, 7, 8, 10].forEach((n, i) => mallet(e, out, at + i * 0.06, note(n), 0.08, 0.5));
      chime(e, out, at + 0.24, note(10), 0.045, 1.4);
      chime(e, out, at + 0.32, note(13), 0.03, 1.2);
      chime(e, out, at + 0.4, note(12), 0.026, 1.4);
    },
  },
};

function perform(e: Engine, name: PlayableSound, at: number, { x, step = 0, volume }: SoundOptions) {
  const pan = x === undefined ? 0 : (Math.min(1, Math.max(0, x)) * 2 - 1) * 0.5;
  const place = Math.max(0, Math.round(step));
  const own = definedSounds.get(name);
  const out = voice(e, pan, (own ?? RECIPES[name as SoundName]).room * e.kit.room.send);
  if (volume !== undefined) out.gain.value = Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : 1;
  if (!own) return RECIPES[name as SoundName].play(e, out, at, place);
  try {
    own.play(toolsFor(e, out, at, place));
  } catch (error) {
    console.error(`woodnote: the sound "${name}" couldn't play.`, error);
  }
}

/* Playing */

// One audio context for the page. The engine on it is built on first use, and built again when the
// kit changes or everything playing is stopped: an engine's sounds are scheduled into it ahead of
// time, so letting the engine go is the one way to stop them all.
let context: AudioContext | null = null;
let engine: Engine | null = null;
const lastPlayed = new Map<string, number>();

// A running audio context keeps the sound card awake, playing silence, for as long as the page is
// open. After a while with nothing to play it is suspended, and the next sound wakes it.
let restMs = 30_000;
let restTimer: ReturnType<typeof setTimeout> | undefined;
/** Suspended by woodnote for want of anything to play, not held by the browser. */
let resting = false;

/** Suspends audio once `restMs` pass with nothing played; each sound starts the wait again. */
function restLater() {
  clearTimeout(restTimer);
  restTimer = setTimeout(() => {
    if (context?.state !== "running") return;
    resting = true;
    void context.suspend().catch(() => {});
  }, restMs);
}

/** How long audio runs with nothing to play before it is suspended. For tests. */
export function setRestDelay(ms: number) {
  restMs = ms;
}

const level = () => MASTER * getSoundConfig().volume;

/** How long everything playing takes to fade when it is stopped: quick, but not a click. */
const FADE = 0.03;

/** Fades out everything `e` is playing and lets it go. */
function retire(e: Engine) {
  const gain = e.master.gain;
  const now = e.ctx.currentTime;
  gain.cancelScheduledValues(now);
  gain.setValueAtTime(gain.value, now);
  gain.linearRampToValueAtTime(0, now + FADE);
  setTimeout(() => e.master.disconnect(), FADE * 1000 + 50);
}

/** Stops every sound that is playing, over 30 ms. Sounds played after it are heard as usual. */
export function stopSounds() {
  if (!engine) return;
  retire(engine);
  // The next sound starts on a fresh engine.
  engine = null;
}

// Turning sounds off silences what is already playing, not only what comes next.
onSoundChange((on) => {
  if (!on) stopSounds();
});

// A new volume reaches sounds already playing, as a knob would.
onVolumeChange(() => {
  if (!engine) return;
  const gain = engine.master.gain;
  const now = engine.ctx.currentTime;
  gain.cancelScheduledValues(now);
  gain.setValueAtTime(gain.value, now);
  gain.setTargetAtTime(level(), now, 0.01);
});

/**
 * Whether the browser would let audio start now: once the visitor has pressed something on the page.
 * Asking before that does nothing but print a warning in Chrome's console. A browser that can't say
 * is asked anyway.
 */
function mayStart() {
  const activation = typeof navigator === "undefined" ? undefined : navigator.userActivation;
  return activation ? activation.hasBeenActive : true;
}

/**
 * The engine, built when there is none and rebuilt, on the same audio context, when the kit changes.
 * `wake` asks the browser to start audio, once it would.
 */
function liveEngine(wake = true): Engine | null {
  if (typeof window === "undefined") return null;
  if (!context) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      context = new Ctor({ latencyHint: "interactive" });
    } catch {
      return null;
    }
    const ctx = context;
    ctx.addEventListener("statechange", () => {
      if (ctx.state !== "running") return;
      resting = false;
      restLater();
    });
  }
  const kit = KITS[getSoundConfig().kit];
  if (engine?.kit !== kit) {
    // Sounds still ringing in the old kit's room fade out with it.
    if (engine) retire(engine);
    engine = buildEngine(context, kit, level());
  }
  if (wake && context.state !== "running" && (resting || mayStart())) void context.resume().catch(() => {});
  return engine;
}

/**
 * Gets sound ready ahead of one that has to be on time: builds the engine, and starts audio if the
 * browser would let it yet. Call it at a quiet moment, or inside a press for a sound that comes after
 * a wait, such as a reply from the network. `force` does it even with sounds off, for a sound the
 * visitor asked to hear. attachSounds does this on every press, so most pages never need it.
 */
export function prepareSound(force = false) {
  if (isSoundEnabled() || force) liveEngine();
}

/**
 * Whether the browser lets the page make sound: false until the visitor's first press on the page,
 * true after it.
 */
export function isSoundUnlocked() {
  // Resting is woodnote's own pause: the browser would still let it play.
  return context?.state === "running" || resting;
}

/** @deprecated Use `prepareSound`, which now does the same, from a press or not. */
export const primeSound = prepareSound;

/** @deprecated Use `isSoundUnlocked`, the same thing under a clearer name. */
export const isSoundLive = isSoundUnlocked;

/** How long a sound asked for while the browser holds audio may wait for it. Any later, it is stale. */
const FRESH_MS = 500;

/**
 * Plays `name` now if the browser is letting the page make sound, or as soon as it does if that comes
 * within `waitMs`, and otherwise not at all. Audio on a context the browser is holding would wait in
 * line and play late, all of it at once, on the visitor's first press.
 */
function playWhenLive(name: PlayableSound, options: SoundOptions, waitMs: number) {
  const play = () => {
    // The engine now, which a kit change or a stop may have replaced while this waited.
    const e = isSoundEnabled() || options.force ? liveEngine(false) : null;
    if (!e) return;
    perform(e, name, e.ctx.currentTime + 0.004, options);
    restLater();
  };
  const ctx = context;
  if (!ctx) return;
  if (ctx.state === "running") return play();
  const hear = () => {
    if (ctx.state !== "running") return;
    stop();
    play();
  };
  const stop = () => {
    clearTimeout(timer);
    ctx.removeEventListener("statechange", hear);
  };
  const timer = setTimeout(stop, waitMs);
  ctx.addEventListener("statechange", hear);
}

/** @deprecated Use `playSound(name, { waitMs })`, which does the same. */
export function playOnArrival(name: PlayableSound, waitMs: number) {
  playSound(name, { waitMs });
}

export function playSound(name: PlayableSound, options: SoundOptions = {}) {
  if (!known(name) || (!isSoundEnabled() && !options.force)) return;
  if (!liveEngine()) return;
  // The same sound twice within a blink is one press heard twice: keep the first. Timed by the wall
  // clock, since the audio clock stands still while the browser holds audio.
  const now = performance.now();
  const gap = name.startsWith("key") ? 12 : 40;
  if (now - (lastPlayed.get(name) ?? -Infinity) < gap) return;
  lastPlayed.set(name, now);
  const waitMs = options.waitMs;
  playWhenLive(name, options, typeof waitMs === "number" && waitMs >= 0 ? waitMs : FRESH_MS);
}

/**
 * Turns sounds on or off, remembers the choice and returns it. Turning on plays "sound-on"; turning
 * off stops whatever is playing and plays "sound-off", so the visitor hears it go.
 */
export function toggleSound(): boolean {
  const next = !isSoundEnabled();
  setSoundEnabled(next);
  playSound(next ? "sound-on" : "sound-off", { force: true });
  return next;
}

export interface RenderOptions extends SoundOptions {
  /** A number that fixes every random choice in the sound, so it renders the same each time. */
  seed?: number;
}

/**
 * Renders one sound offline into `seconds` of stereo at `rate`, starting `lead` seconds before the
 * sound does. An unknown name renders silence.
 */
export function renderAt(name: PlayableSound, options: RenderOptions, seconds: number, rate: number, lead: number) {
  const ctx = new OfflineAudioContext(2, Math.ceil(rate * seconds), rate);
  // Everything random is chosen while the sound is laid out, before rendering starts.
  seeded(seedOf(options.seed), () => {
    const e = buildEngine(ctx, KITS[getSoundConfig().kit], level());
    if (known(name)) perform(e, name, lead, options);
  });
  return ctx.startRendering();
}

/** A seed, or undefined for none: a number that isn't one is reported and left out. */
export function seedOf(seed: unknown): number | undefined {
  if (seed === undefined || (typeof seed === "number" && Number.isFinite(seed))) return seed;
  console.warn(`woodnote: a seed is a number, not ${JSON.stringify(seed)}, so this one is random.`);
  return undefined;
}

/**
 * Renders one sound offline, to check its level and length without a speaker. It starts 10 ms in. An
 * unknown name renders silence. `seed` makes it render the same each time.
 */
export function renderSound(name: PlayableSound, options: RenderOptions = {}, seconds = 2.5) {
  return renderAt(name, options, seconds, 44100, 0.01);
}
