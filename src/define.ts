// Sounds of your own, made from the instruments woodnote's own sounds are made from. They play in the
// key and scale in use, on the kit in use and in the same room, so they agree with everything else.
import { air, blip, drift, swish, type Engine } from "./synth.js";
import { page } from "./page.js";
import { note } from "./tuning.js";

declare const defined: unique symbol;

/** The name of a sound made with `defineSound`. `playSound`, `renderSound` and `data-sound` take it. */
export type DefinedSound<Name extends string = string> = Name & { readonly [defined]: true };

export interface PartOptions {
  /** When it starts, in seconds after the sound does. Default 0. */
  at?: number;
  /** How loud, from 0 to 2, where 1 is how loud woodnote's own sounds play it. Default 1. */
  level?: number;
}

export interface MalletOptions extends PartOptions {
  /** How long it rings, in seconds. Default 0.4. */
  decay?: number;
}

export interface ChimeOptions extends PartOptions {
  /** How long it rings, in seconds. Default 1.2. */
  decay?: number;
  /** On wood and glass, the overtone's distance above the note, as a multiple of it. Default 4. */
  ratio?: number;
  /** On wood and glass, how bright the strike is. Default 1.4. */
  brightness?: number;
}

export interface MarimbaOptions extends PartOptions {
  /** Where it sits, from -1 (left) to 1 (right). By default low notes sit left and high ones right. */
  pan?: number;
  /** How much longer than usual it rings: 2 is twice as long. Default 1. */
  linger?: number;
}

export interface BloomOptions extends PartOptions {
  /** How long it swells and fades, in seconds. Default 4. */
  length?: number;
}

export interface GlowOptions extends PartOptions {
  /** How long it is held, in seconds. Default 1. */
  length?: number;
  /** The filter's cutoff at the start, in hertz. Default 300. */
  from?: number;
  /** The filter's cutoff at the end, in hertz: above `from` it opens, below it closes. Default 1500. */
  to?: number;
  /** When it is loudest, as a share of its length. Default 0.4. */
  peak?: number;
}

export interface AirOptions extends PartOptions {
  /** How long it lasts, in seconds. Default 0.014. */
  length?: number;
  /** How narrow the band of noise is: higher sounds more like a pitch. Default 2.6. */
  q?: number;
}

export interface SwishOptions extends PartOptions {
  /** How long it lasts, in seconds. Default 0.2. */
  length?: number;
  /** How narrow the band of noise is. Default 0.8. */
  q?: number;
  /** When it is loudest, as a share of its length. Default 0.5. */
  peak?: number;
  /** Where it starts and ends, each from -1 (left) to 1 (right): `[-0.4, 0.4]` moves left to right. */
  pan?: [from: number, to: number];
}

export interface BlipOptions extends PartOptions {
  /** How long it lasts, in seconds. Default 0.04. */
  decay?: number;
  /** A frequency to slide to as it fades, in hertz. */
  glideTo?: number;
}

/**
 * What a sound is made with. Every tuned instrument takes a frequency in hertz: `note(n)` gives the
 * notes of the scale in use, so the sound changes key with everything else.
 */
export interface SoundTools {
  /** The `step` it was played with, 0 when none was given: an option's place in a row. */
  step: number;
  /** The nth note of the scale in use, in hertz: 0 is the key's root near D4, 5 an octave up, -5 an octave down. */
  note(n: number): number;
  /** A number near 1, up to `amount` above or below it and different each time: `2400 * drift(0.1)`. */
  drift(amount: number): number;
  /** A short struck note: a wooden bar on the wood kit. */
  mallet(hz: number, options?: MalletOptions): void;
  /** A bright, ringing note: a music-box tine on the wood kit. */
  chime(hz: number, options?: ChimeOptions): void;
  /** A marimba note that rings on for seconds, for slow phrases. */
  marimba(hz: number, options?: MarimbaOptions): void;
  /** A deep, soft swell of bass under a long sound. */
  bloom(hz: number, options?: BloomOptions): void;
  /** A held chord under a filter that opens or closes, like the light changing in a room. */
  glow(hz: number[], options?: GlowOptions): void;
  /** A tick of filtered noise around `hz`: the click of a tap or a key. */
  air(hz: number, options?: AirOptions): void;
  /** Air moving past: noise swept from one frequency to another while it swells and fades. */
  swish(fromHz: number, toHz: number, options?: SwishOptions): void;
  /** A short untuned blip in the kit's own waveform: the body of a tap or a key. */
  blip(hz: number, options?: BlipOptions): void;
}

export interface SoundRecipe {
  /**
   * How much of it rings in the room, from 0 (dry) to 1. Woodnote's own sounds use from 0.02 for
   * `hover` to 0.34 for `added`. Default 0.15.
   */
  room?: number;
  /** Plays the sound once, with what `tools` holds. Times are in seconds after it starts. */
  play(tools: SoundTools): void;
}

/** A sound defined and checked, ready to play. */
export interface Defined {
  room: number;
  play: (tools: SoundTools) => void;
}

/**
 * The sounds defined for every woodnote so far, by name. They are kept with the page, so a second copy
 * of woodnote in a bundle, or the export command's own copy, plays them too.
 */
export const definedSounds = /* @__PURE__ */ page().defined as Map<string, Defined>;

/** How loud each instrument plays at level 1: about where woodnote's own sounds play it. */
const USUAL = { mallet: 0.08, chime: 0.04, marimba: 0.06, bloom: 0.2, glow: 0.02, air: 0.25, swish: 0.07, blip: 0.08 };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
/** A number, or `fallback` when none was given or it isn't one. */
const num = (value: unknown, fallback: number) => (typeof value === "number" && Number.isFinite(value) ? value : fallback);
/** A length or a ratio above 0, or undefined for the instrument's own default. */
const positive = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined);
const side = (value: unknown) => clamp(num(value, 0), -1, 1);

/** A frequency someone can hear. A small number is most likely a note's place, meant for `note()`. */
function hz(part: string, value: unknown): number {
  if (typeof value === "number" && value >= 20 && value <= 20000) return value;
  throw new TypeError(`woodnote: ${part} takes a frequency from 20 to 20000 Hz, such as note(5), not ${String(value)}.`);
}

/** The tools for one playing of a sound, starting at `start` and played into `out`. */
export function toolsFor(e: Engine, out: AudioNode, start: number, step: number): SoundTools {
  const at = (when: unknown) => start + Math.max(0, num(when, 0));
  const loud = (usual: number, level: unknown) => usual * clamp(num(level, 1), 0, 2);
  return {
    step,
    note: (n) => note(Math.round(n)),
    drift,
    mallet: (freq, o = {}) =>
      e.kit.mallet(e, out, at(o.at), hz("mallet", freq), loud(USUAL.mallet, o.level), positive(o.decay)),
    chime: (freq, o = {}) =>
      e.kit.chime(
        e,
        out,
        at(o.at),
        hz("chime", freq),
        loud(USUAL.chime, o.level),
        positive(o.decay),
        positive(o.ratio),
        positive(o.brightness)
      ),
    marimba: (freq, o = {}) =>
      e.kit.marimba(
        e,
        out,
        at(o.at),
        hz("marimba", freq),
        loud(USUAL.marimba, o.level),
        o.pan === undefined ? undefined : side(o.pan),
        positive(o.linger)
      ),
    bloom: (freq, o = {}) =>
      e.kit.bloom(e, out, at(o.at), hz("bloom", freq), loud(USUAL.bloom, o.level), positive(o.length) ?? 4),
    glow: (freqs, o = {}) =>
      e.kit.glow(
        e,
        out,
        at(o.at),
        Array.from(freqs, (f) => hz("glow", f)),
        {
          length: positive(o.length) ?? 1,
          level: loud(USUAL.glow, o.level),
          from: hz("glow's from", o.from ?? 300),
          to: hz("glow's to", o.to ?? 1500),
          peak: clamp(num(o.peak, 0.4), 0.05, 0.95),
        }
      ),
    air: (freq, o = {}) =>
      air(e, out, at(o.at), hz("air", freq), positive(o.q) ?? 2.6, positive(o.length) ?? 0.014, loud(USUAL.air, o.level)),
    swish: (from, to, o = {}) =>
      swish(e, out, at(o.at), {
        from: hz("swish", from),
        to: hz("swish", to),
        length: positive(o.length) ?? 0.2,
        level: loud(USUAL.swish, o.level),
        q: positive(o.q) ?? 0.8,
        peak: clamp(num(o.peak, 0.5), 0.05, 0.95),
        pan: o.pan ? [side(o.pan[0]), side(o.pan[1])] : undefined,
      }),
    blip: (freq, o = {}) =>
      blip(
        e,
        out,
        at(o.at),
        hz("blip", freq),
        loud(USUAL.blip, o.level),
        positive(o.decay) ?? 0.04,
        o.glideTo === undefined ? undefined : hz("blip's glideTo", o.glideTo)
      ),
  };
}

/** Names `data-sound` already uses for something else. */
const RESERVED = ["none", "custom"];

/** Defines `name` in `sounds`, or reports why it can't. */
export function defineIn<Name extends string>(sounds: Map<string, Defined>, name: Name, recipe: SoundRecipe): DefinedSound<Name> {
  const problem =
    typeof name !== "string" || name.trim() === ""
      ? "a sound needs a name"
      : RESERVED.includes(name)
        ? `"${name}" already means data-sound="${name}"`
        : typeof recipe?.play !== "function"
          ? `the sound "${name}" needs a play function`
          : null;
  // A sound is never worth breaking a page over: a mistake is reported and the sound left out.
  if (problem) console.warn(`woodnote: ${problem}, so it wasn't defined.`);
  else {
    const room = recipe.room === undefined ? 0.15 : clamp(num(Number(recipe.room), 0), 0, 1);
    sounds.set(name, { room, play: recipe.play.bind(recipe) });
  }
  return name as DefinedSound<Name>;
}

/**
 * Makes a sound of your own from woodnote's instruments, under a name that `playSound`, `renderSound`
 * and `data-sound` then take, in every woodnote on the page. It plays in each one's key, scale and kit,
 * in the same room as the rest. A built-in name replaces that sound everywhere; defining a name again
 * replaces it too. Returns the name, typed so TypeScript accepts it wherever a sound's name goes.
 */
export function defineSound<Name extends string>(name: Name, recipe: SoundRecipe): DefinedSound<Name> {
  return defineIn(definedSounds, name, recipe);
}
