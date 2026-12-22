// Interface sounds, synthesised with the Web Audio API so there are no files to load.
//
// Every tuned sound comes from D major pentatonic, so any two of them, together or one after the
// other, agree. Notes are a soft wooden bar (a mallet) or a music-box tine, movement is filtered
// air, and everything plays in one small room, so a whole interface sounds like a single instrument.

import { getVolume, isSoundEnabled, setSoundEnabled } from "./settings.js";

export const SOUND_NAMES = [
  "tap", // any press: a soft wooden tick
  "select", // one option of several: a note that climbs with the option's place
  "deselect",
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
  "notice",
  "error",
  "grab",
  "drop",
  "key",
  "key-miss",
  "key-space",
  "key-back",
  "complete",
  "record",
  "added", // something lands in a list: a marimba run that lands at 0.65s
  "landing", // a first arrival: a slow marimba phrase over a deep bass, about five seconds
] as const;

export type SoundName = (typeof SOUND_NAMES)[number];

export interface SoundOptions {
  /** Where it happened across the screen, from 0 at the left edge to 1 at the right. */
  x?: number;
  /** Its place in a row of options or pages, which picks the note. */
  step?: number;
  /** Play even with sounds turned off, for something the visitor asked to hear. */
  force?: boolean;
}

export function isSoundName(value: string): value is SoundName {
  return (SOUND_NAMES as readonly string[]).includes(value);
}

/* Tuning */

const D4 = 293.66;
const PENTATONIC = [0, 2, 4, 7, 9];

/** The nth note of D major pentatonic counted from D4: 5 is D5, -5 is D3. */
function note(n: number) {
  const octave = Math.floor(n / 5);
  const degree = ((n % 5) + 5) % 5;
  return D4 * Math.pow(2, octave + PENTATONIC[degree] / 12);
}

/** A little drift, so a sound heard twenty times in a row is never quite the same twice. */
const drift = (amount: number) => 1 + (Math.random() * 2 - 1) * amount;

/* Engine */

/** The level at full volume, under the limiter's make-up gain. */
const MASTER = 0.68;

interface Engine {
  ctx: BaseAudioContext;
  master: GainNode;
  dry: AudioNode;
  room: AudioNode;
  noise: AudioBuffer;
}

function whiteNoise(ctx: BaseAudioContext) {
  const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

/** A small, warm room: stereo noise that fades out and darkens as it fades. */
function roomImpulse(ctx: BaseAudioContext, seconds: number) {
  const rate = ctx.sampleRate;
  const length = Math.floor(rate * seconds);
  const impulse = ctx.createBuffer(2, length, rate);
  const preDelay = Math.floor(rate * 0.012);
  for (let channel = 0; channel < 2; channel++) {
    const data = impulse.getChannelData(channel);
    let low = 0;
    for (let i = preDelay; i < length; i++) {
      const t = i / length;
      const smoothing = 0.2 + 0.7 * t;
      low = low * smoothing + (Math.random() * 2 - 1) * (1 - smoothing);
      data[i] = low * Math.pow(1 - t, 2.6);
    }
  }
  return impulse;
}

function buildEngine(ctx: BaseAudioContext): Engine {
  // A limiter, so a burst of quick presses never gets loud. Its automatic make-up gain is
  // taken back by the master level.
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -6;
  limiter.knee.value = 6;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.1;
  const master = ctx.createGain();
  master.gain.value = MASTER * getVolume();
  limiter.connect(master).connect(ctx.destination);

  const dry = ctx.createGain();
  dry.connect(limiter);

  const reverb = ctx.createConvolver();
  reverb.buffer = roomImpulse(ctx, 1.8);
  const darken = ctx.createBiquadFilter();
  darken.type = "lowpass";
  darken.frequency.value = 5200;
  const room = ctx.createGain();
  room.connect(reverb).connect(darken).connect(limiter);

  return { ctx, master, dry, room, noise: whiteNoise(ctx) };
}

/** One sound's way out: placed left or right, with some of it sent to the room. */
function voice(e: Engine, pan: number, room: number): AudioNode {
  const input = e.ctx.createGain();
  let tail: AudioNode = input;
  if (pan !== 0 && typeof e.ctx.createStereoPanner === "function") {
    const panner = e.ctx.createStereoPanner();
    panner.pan.value = pan;
    input.connect(panner);
    tail = panner;
  }
  tail.connect(e.dry);
  if (room > 0) {
    const send = e.ctx.createGain();
    send.gain.value = room;
    tail.connect(send).connect(e.room);
  }
  return input;
}

/* Instruments */

function envelope(param: AudioParam, at: number, peak: number, attack: number, decay: number) {
  param.setValueAtTime(0, at);
  param.linearRampToValueAtTime(peak, at + attack);
  param.setTargetAtTime(0, at + attack, decay / 5);
}

/** A rise to a peak and a fall back to silence, as a gain curve. */
function swell(peak: number, level: number) {
  const curve = new Float32Array(48);
  for (let i = 0; i < curve.length; i++) {
    const t = i / (curve.length - 1);
    const shape =
      t < peak
        ? Math.sin(((t / peak) * Math.PI) / 2)
        : Math.cos((((t - peak) / (1 - peak)) * Math.PI) / 2);
    curve[i] = level * shape * shape;
  }
  return curve;
}

function tone(
  e: Engine,
  out: AudioNode,
  at: number,
  freq: number,
  level: number,
  decay: number,
  glideTo?: number
) {
  const osc = e.ctx.createOscillator();
  osc.frequency.setValueAtTime(freq, at);
  if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, at + decay);
  const amp = e.ctx.createGain();
  amp.gain.value = 0;
  envelope(amp.gain, at, level, 0.003, decay);
  osc.connect(amp).connect(out);
  osc.start(at);
  osc.stop(at + decay * 1.25 + 0.01);
}

/** A short breath of filtered noise: a tick, a click, a key. */
function air(
  e: Engine,
  out: AudioNode,
  at: number,
  freq: number,
  q: number,
  length: number,
  level: number
) {
  const source = e.ctx.createBufferSource();
  source.buffer = e.noise;
  const filter = e.ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = freq;
  filter.Q.value = q;
  const amp = e.ctx.createGain();
  amp.gain.value = 0;
  envelope(amp.gain, at, level, 0.001, length);
  source.connect(filter).connect(amp).connect(out);
  source.start(at, Math.random() * 0.8, length * 1.3);
}

interface Sweep {
  from: number;
  to: number;
  length: number;
  level: number;
  q?: number;
  peak?: number;
  pan?: [number, number];
}

/** Air moving past: noise through a band-pass that sweeps while it swells and falls away. */
function swish(e: Engine, out: AudioNode, at: number, { from, to, length, level, q = 0.8, peak = 0.5, pan }: Sweep) {
  const source = e.ctx.createBufferSource();
  source.buffer = e.noise;
  source.loop = true;
  const filter = e.ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.Q.value = q;
  filter.frequency.setValueAtTime(from, at);
  filter.frequency.exponentialRampToValueAtTime(to, at + length);
  const amp = e.ctx.createGain();
  amp.gain.value = 0;
  amp.gain.setValueCurveAtTime(swell(peak, level), at, length);
  source.connect(filter).connect(amp);
  let tail: AudioNode = amp;
  if (pan && typeof e.ctx.createStereoPanner === "function") {
    const panner = e.ctx.createStereoPanner();
    panner.pan.setValueAtTime(pan[0], at);
    panner.pan.linearRampToValueAtTime(pan[1], at + length);
    amp.connect(panner);
    tail = panner;
  }
  tail.connect(out);
  source.start(at, Math.random() * 0.5);
  source.stop(at + length + 0.02);
}

/** A struck wooden bar: a round note, a faint ring two octaves up and the felt of the mallet. */
function mallet(e: Engine, out: AudioNode, at: number, freq: number, level: number, decay = 0.4) {
  const f = freq * drift(0.002);
  tone(e, out, at, f, level, decay);
  tone(e, out, at, f * 3.99, level * 0.14, decay * 0.2);
  air(e, out, at, Math.min(f * 5, 7000), 1.4, 0.012, level * 0.6);
}

/** A music-box tine: bright at the strike, pure as it rings. */
function chime(e: Engine, out: AudioNode, at: number, freq: number, level: number, decay = 1.2, ratio = 4, brightness = 1.4) {
  const carrier = e.ctx.createOscillator();
  carrier.frequency.value = freq;
  const modulator = e.ctx.createOscillator();
  modulator.frequency.value = freq * ratio;
  const depth = e.ctx.createGain();
  depth.gain.setValueAtTime(freq * brightness, at);
  depth.gain.setTargetAtTime(0, at, decay / 8);
  modulator.connect(depth).connect(carrier.frequency);
  const amp = e.ctx.createGain();
  amp.gain.value = 0;
  envelope(amp.gain, at, level, 0.002, decay);
  carrier.connect(amp).connect(out);
  const end = at + decay * 1.25 + 0.01;
  carrier.start(at);
  modulator.start(at);
  carrier.stop(end);
  modulator.stop(end);
}

interface Light {
  length: number;
  level: number;
  from: number;
  to: number;
  peak?: number;
}

/** A held chord under a filter that opens or closes, like the light changing in a room. */
function glow(e: Engine, out: AudioNode, at: number, freqs: number[], { length, level, from, to, peak = 0.4 }: Light) {
  const filter = e.ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.Q.value = 0.5;
  filter.frequency.setValueAtTime(from, at);
  filter.frequency.exponentialRampToValueAtTime(to, at + length);
  const amp = e.ctx.createGain();
  amp.gain.value = 0;
  amp.gain.setValueCurveAtTime(swell(peak, level), at, length);
  filter.connect(amp).connect(out);
  for (const freq of freqs) {
    for (const cents of [-7, 7]) {
      const osc = e.ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.value = freq;
      osc.detune.value = cents;
      osc.connect(filter);
      osc.start(at);
      osc.stop(at + length + 0.02);
    }
  }
}

/** A path to `out` placed left or right of centre. */
function placed(e: Engine, out: AudioNode, pan: number): AudioNode {
  if (pan === 0 || typeof e.ctx.createStereoPanner !== "function") return out;
  const panner = e.ctx.createStereoPanner();
  panner.pan.value = pan;
  panner.connect(out);
  return panner;
}

/**
 * A marimba bar with a deep resonator, under a soft yarn mallet, kept clean. The strike is clear and
 * falls away quickly, the overtone two octaves up gives it its wood and fades first, and what is left is
 * the pure fundamental, held long by the tube under the bar. Low bars ring longest and sit to the left,
 * as if heard from the player's side. `linger` lets a note ring on.
 */
function marimba(e: Engine, out: AudioNode, at: number, freq: number, level: number, pan?: number, linger = 1) {
  const f = freq * drift(0.0015);
  const ring = 4 * Math.pow(587.33 / f, 0.25) * linger; // D5 rings for 4s, D3 for 5.7s
  const side = placed(e, out, pan ?? Math.max(-0.3, Math.min(0.3, Math.log2(f / D4) * 0.2)));

  const bar = e.ctx.createOscillator();
  bar.frequency.value = f;
  const strike = e.ctx.createGain();
  strike.gain.value = 0;
  envelope(strike.gain, at, level * 0.75, 0.004, ring * 0.3);
  const tube = e.ctx.createGain();
  tube.gain.value = 0;
  envelope(tube.gain, at, level * 0.42, 0.05, ring);
  bar.connect(strike).connect(side);
  bar.connect(tube).connect(side);
  bar.start(at);
  bar.stop(at + ring * 1.25 + 0.05);

  tone(e, side, at, f * 3.99, level * 0.12, Math.min(ring * 0.18, 0.9));
  air(e, side, at, Math.min(f * 1.5, 1800), 0.8, 0.014, level * 0.18);
}

/**
 * A deep, soft swell of bass. A low note settles onto its pitch, bright for a moment and then only
 * warm, as a filter closes over its harmonics: those harmonics are what a laptop or a phone can play,
 * so the bass is still heard there. An octave under it is for headphones and bigger speakers.
 */
function bloom(e: Engine, out: AudioNode, at: number, freq: number, level: number, length: number) {
  const real = new Float32Array([0, 0, 0, 0, 0]);
  const imag = new Float32Array([0, 1, 0.22, 0.06, 0]);
  const body = e.ctx.createOscillator();
  body.setPeriodicWave(e.ctx.createPeriodicWave(real, imag));
  body.frequency.setValueAtTime(freq * 1.03, at);
  body.frequency.exponentialRampToValueAtTime(freq, at + 0.2);
  const warmth = e.ctx.createBiquadFilter();
  warmth.type = "lowpass";
  warmth.Q.value = 0.4;
  warmth.frequency.setValueAtTime(800, at);
  warmth.frequency.exponentialRampToValueAtTime(140, at + 1.4);
  const amp = e.ctx.createGain();
  amp.gain.value = 0;
  envelope(amp.gain, at, level, 0.05, length);
  body.connect(warmth).connect(amp).connect(out);

  const sub = e.ctx.createOscillator();
  sub.frequency.value = freq / 2;
  const subAmp = e.ctx.createGain();
  subAmp.gain.value = 0;
  envelope(subAmp.gain, at, level * 0.55, 0.14, length * 1.1);
  sub.connect(subAmp).connect(out);

  const end = at + length * 1.4;
  body.start(at);
  sub.start(at);
  body.stop(end);
  sub.stop(end);
}

/** A touch late or early and a touch soft or firm, the way a player's hands are. */
const human = (at: number, level: number): [number, number] => [at + (Math.random() - 0.5) * 0.016, level * drift(0.06)];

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
      tone(e, out, at, 1250 * drift(0.05), 0.028, 0.022, 760);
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
  notice: {
    room: 0.14,
    play: (e, out, at) => {
      mallet(e, out, at, note(8), 0.07, 0.32);
    },
  },
  error: {
    room: 0.1,
    play: (e, out, at) => {
      // F4 and E♭4 sit outside the scale on purpose: the one sound that should not resolve.
      mallet(e, out, at, 349.23, 0.09, 0.2);
      mallet(e, out, at + 0.11, 311.13, 0.09, 0.4);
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
      tone(e, out, at, 170, 0.1, 0.08, 105);
      air(e, out, at + 0.005, 900, 0.9, 0.05, 0.14);
    },
  },
  key: {
    room: 0.03,
    play: (e, out, at) => {
      air(e, out, at, 1500 * drift(0.15), 1.3, 0.02, 0.26 * drift(0.15));
      tone(e, out, at, 330 * drift(0.06), 0.045, 0.03, 190);
    },
  },
  "key-miss": {
    room: 0.03,
    play: (e, out, at) => {
      air(e, out, at, 700 * drift(0.1), 1, 0.028, 0.26);
      tone(e, out, at, 150, 0.08, 0.05, 95);
    },
  },
  "key-space": {
    room: 0.04,
    play: (e, out, at) => {
      air(e, out, at, 1000 * drift(0.1), 1.1, 0.03, 0.3);
      tone(e, out, at, 230, 0.06, 0.045, 130);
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

function perform(e: Engine, name: SoundName, at: number, { x, step = 0 }: SoundOptions) {
  const recipe = RECIPES[name];
  const pan = x === undefined ? 0 : (Math.min(1, Math.max(0, x)) * 2 - 1) * 0.5;
  recipe.play(e, voice(e, pan, recipe.room), at, Math.max(0, Math.round(step)));
}

/* Playing */

let engine: Engine | null = null;
const lastPlayed = new Map<SoundName, number>();

/** The engine, built on first use. `wake` asks the browser to start audio, which only works in a gesture. */
function liveEngine(wake = true): Engine | null {
  if (typeof window === "undefined") return null;
  if (!engine) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      engine = buildEngine(new Ctor({ latencyHint: "interactive" }));
    } catch {
      return null;
    }
  }
  engine.master.gain.value = MASTER * getVolume();
  const ctx = engine.ctx as AudioContext;
  if (wake && ctx.state !== "running") void ctx.resume().catch(() => {});
  return engine;
}

/** Browsers hold audio until the visitor does something. Call this from any gesture. */
export function primeSound(force = false) {
  if (isSoundEnabled() || force) liveEngine();
}

/** Whether the browser is letting the page make sound right now. */
export function isSoundLive() {
  return (engine?.ctx as AudioContext | undefined)?.state === "running";
}

/** Builds the engine ahead of a sound that must be on time, at a moment when nothing is moving. */
export function prepareSound() {
  if (isSoundEnabled()) liveEngine(false);
}

/**
 * Plays a sound as the page arrives. A browser lets a page make sound by itself only once the visitor
 * has pressed something on the site, so on a first visit it can't be heard yet. Then it waits for the
 * visitor's first press and plays with it, if that comes within `waitMs`.
 */
export function playOnArrival(name: SoundName, waitMs: number) {
  if (!isSoundEnabled()) return;
  const e = liveEngine(false);
  if (!e) return;
  const ctx = e.ctx as AudioContext;
  const until = performance.now() + waitMs;
  const hear = () => {
    if (ctx.state !== "running") return false;
    stop();
    if (isSoundEnabled() && performance.now() <= until) perform(e, name, ctx.currentTime + 0.004, {});
    return true;
  };
  const stop = () => {
    clearTimeout(timer);
    ctx.removeEventListener("statechange", hear);
  };
  const timer = setTimeout(stop, waitMs);
  if (!hear()) ctx.addEventListener("statechange", hear);
}

export function playSound(name: SoundName, options: SoundOptions = {}) {
  if (!isSoundEnabled() && !options.force) return;
  const e = liveEngine();
  if (!e) return;
  const now = e.ctx.currentTime;
  // The same sound twice within a blink is one press heard twice: keep the first.
  const gap = name.startsWith("key") ? 0.012 : 0.04;
  if (now - (lastPlayed.get(name) ?? -1) < gap) return;
  lastPlayed.set(name, now);
  perform(e, name, now + 0.004, options);
}

/**
 * Turns sounds on or off, remembers the choice and returns it. Turning on plays "sound-on";
 * turning off plays "sound-off" first, so the visitor hears it go.
 */
export function toggleSound(): boolean {
  const next = !isSoundEnabled();
  if (next) {
    setSoundEnabled(true);
    playSound("sound-on");
  } else {
    playSound("sound-off");
    setSoundEnabled(false);
  }
  return next;
}

/** Renders one sound offline, to check its level and length without a speaker. */
export function renderSound(name: SoundName, options: SoundOptions = {}, seconds = 2.5) {
  const rate = 44100;
  const ctx = new OfflineAudioContext(2, Math.ceil(rate * seconds), rate);
  perform(buildEngine(ctx), name, 0.01, options);
  return ctx.startRendering();
}
