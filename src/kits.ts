// Four sets of instruments for the same sounds. A recipe asks for a mallet, a chime, a marimba, a
// bloom of bass or a glowing chord, and the kit decides what that sounds like.
import type { KitName } from "./settings.js";
import {
  air,
  bass,
  chord,
  drift,
  envelope,
  fm,
  partial,
  placed,
  tone,
  type Engine,
  type Kit,
} from "./synth.js";
import { sideOf } from "./tuning.js";

/** How long a note near D5 rings; lower notes ring longer, as real bars and tines do. */
const ringFor = (freq: number, seconds: number) => seconds * Math.pow(587.33 / freq, 0.25);

/* Wood: soft wooden bars and music-box tines in a small, warm room */

/** A struck wooden bar: a round note, a faint ring two octaves up and the felt of the mallet. */
function woodMallet(e: Engine, out: AudioNode, at: number, freq: number, level: number, decay = 0.4) {
  const f = freq * drift(0.002);
  tone(e, out, at, f, level, decay);
  tone(e, out, at, f * 3.99, level * 0.14, decay * 0.2);
  air(e, out, at, Math.min(f * 5, 7000), 1.4, 0.012, level * 0.6);
}

/** A music-box tine: bright at the strike, pure as it rings. */
function musicBox(e: Engine, out: AudioNode, at: number, freq: number, level: number, decay = 1.2, ratio = 4, brightness = 1.4) {
  fm(e, out, at, freq, level, decay, ratio, brightness);
}

/**
 * A marimba bar with a deep resonator, under a soft yarn mallet, kept clean. The strike is clear and
 * falls away quickly, the overtone two octaves up gives it its wood and fades first, and what is left is
 * the pure fundamental, held long by the tube under the bar.
 */
function woodMarimba(e: Engine, out: AudioNode, at: number, freq: number, level: number, pan?: number, linger = 1) {
  const f = freq * drift(0.0015);
  const ring = ringFor(f, 4) * linger; // D5 rings for 4s, D3 for 5.7s
  const side = placed(e, out, pan ?? sideOf(f));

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

const wood: Kit = {
  name: "wood",
  room: { seconds: 1.8, tone: 5200, send: 1 },
  noise: "white",
  air: 1,
  blip: { type: "sine", level: 1 },
  mallet: woodMallet,
  chime: musicBox,
  marimba: woodMarimba,
  bloom: (e, out, at, freq, level, length) => bass(e, out, at, freq, level, length),
  glow: (e, out, at, freqs, light) => chord(e, out, at, freqs, light),
};

/* Glass: small bells and a vibraphone in a bright, open hall */

/** A tap on glass: a clear note with the uneven overtones of a bell, ringing longer than wood. */
function glassMallet(e: Engine, out: AudioNode, at: number, freq: number, level: number, decay = 0.4) {
  const f = freq * drift(0.002);
  const ring = decay * 1.6;
  tone(e, out, at, f, level * 0.9, ring);
  tone(e, out, at, f * 2.76, level * 0.22, ring * 0.45);
  tone(e, out, at, f * 5.4, level * 0.07, ring * 0.22);
  air(e, out, at, Math.min(f * 6, 9000), 2.2, 0.006, level * 0.22);
}

/** A small bell: the modulator off a whole-number ratio, so the overtones shimmer instead of blending. */
function bell(e: Engine, out: AudioNode, at: number, freq: number, level: number, decay = 1.2, ratio = 4, brightness = 1.4) {
  fm(e, out, at, freq, level * 0.95, decay * 1.5, ratio * 0.875, brightness * 0.8);
  tone(e, out, at, freq * 2, level * 0.1, decay * 0.6);
}

/** A vibraphone: a pure bar under a slow tremolo, with a little metal two octaves up. */
function vibraphone(e: Engine, out: AudioNode, at: number, freq: number, level: number, pan?: number, linger = 1) {
  const f = freq * drift(0.0015);
  const ring = ringFor(f, 4.5) * linger;
  const side = placed(e, out, pan ?? sideOf(f));
  const end = at + ring * 1.25 + 0.05;

  const bar = e.ctx.createOscillator();
  bar.frequency.value = f;
  const amp = e.ctx.createGain();
  amp.gain.value = 0;
  envelope(amp.gain, at, level * 0.62, 0.004, ring);
  // The tremolo sits after the envelope, so it only ever shapes the note, never adds to silence.
  const tremolo = e.ctx.createGain();
  tremolo.gain.value = 0.8;
  const motor = e.ctx.createOscillator();
  motor.frequency.value = 5.2;
  const depth = e.ctx.createGain();
  depth.gain.value = 0.2;
  motor.connect(depth).connect(tremolo.gain);
  bar.connect(amp).connect(tremolo).connect(side);
  bar.start(at);
  motor.start(at);
  bar.stop(end);
  motor.stop(end);

  tone(e, side, at, f * 4, level * 0.07, Math.min(ring * 0.15, 0.8));
  air(e, side, at, Math.min(f * 4, 6000), 1.6, 0.008, level * 0.12);
}

const glass: Kit = {
  name: "glass",
  room: { seconds: 2.6, tone: 7500, send: 1.25 },
  noise: "white",
  air: 1,
  blip: { type: "sine", level: 1 },
  mallet: glassMallet,
  chime: bell,
  marimba: vibraphone,
  bloom: (e, out, at, freq, level, length) => bass(e, out, at, freq, level * 0.9, length, [1, 0.1, 0.02]),
  glow: (e, out, at, freqs, light) => chord(e, out, at, freqs, { ...light, level: light.level * 1.2 }, "sine"),
};

/* Felt: muted notes, as if every hammer were wrapped in felt, in a small, dark room */

/** A felt hammer: a soft start, a round note and only a hint of the string's second harmonic. */
function feltMallet(e: Engine, out: AudioNode, at: number, freq: number, level: number, decay = 0.4) {
  const f = freq * drift(0.002);
  partial(e, out, at, f, level * 0.9, decay * 0.85, { attack: 0.012 });
  partial(e, out, at, f * 2, level * 0.1, decay * 0.3, { attack: 0.01 });
  air(e, out, at, Math.min(f * 1.5, 1200), 0.7, 0.02, level * 0.3);
}

/** A soft tine: no metal in the strike, just a warm note with two quiet harmonics. */
function softTine(e: Engine, out: AudioNode, at: number, freq: number, level: number, decay = 1.2) {
  partial(e, out, at, freq, level * 0.95, decay * 0.9, { attack: 0.008 });
  partial(e, out, at, freq * 2, level * 0.12, decay * 0.4, { attack: 0.008 });
  partial(e, out, at, freq * 3, level * 0.04, decay * 0.2, { attack: 0.008 });
}

/** A felt piano note for phrases: unhurried at the start and rounder than the marimba. */
function feltPiano(e: Engine, out: AudioNode, at: number, freq: number, level: number, pan?: number, linger = 1) {
  const f = freq * drift(0.0015);
  const ring = ringFor(f, 3) * linger;
  const side = placed(e, out, pan ?? sideOf(f));
  partial(e, side, at, f, level * 0.7, ring, { attack: 0.015 });
  partial(e, side, at, f * 2, level * 0.08, ring * 0.25, { attack: 0.012 });
  air(e, side, at, Math.min(f * 1.2, 900), 0.7, 0.02, level * 0.12);
}

const felt: Kit = {
  name: "felt",
  room: { seconds: 1.2, tone: 3200, send: 0.8 },
  noise: "white",
  air: 0.75,
  blip: { type: "sine", level: 0.85 },
  mallet: feltMallet,
  chime: softTine,
  marimba: feltPiano,
  bloom: (e, out, at, freq, level, length) => bass(e, out, at, freq, level * 0.9, length, [1, 0.15, 0.03]),
  glow: (e, out, at, freqs, light) =>
    chord(e, out, at, freqs, { ...light, from: light.from * 0.7, to: light.to * 0.7, level: light.level * 1.2 }, "sine"),
};

/* Chip: square and triangle waves and stepped noise, like an old game console, almost dry */

/** A square-wave blip, with the octave above flicked in just after, as old games did. */
function chipMallet(e: Engine, out: AudioNode, at: number, freq: number, level: number, decay = 0.4) {
  partial(e, out, at, freq, level * 0.7, decay * 0.55, { type: "square", attack: 0.001 });
  partial(e, out, at + 0.025, freq * 2, level * 0.24, decay * 0.3, { type: "square", attack: 0.001 });
}

/** A square-wave note with one quieter echo, the way chip music fakes a room. */
function chipChime(e: Engine, out: AudioNode, at: number, freq: number, level: number, decay = 1.2) {
  partial(e, out, at, freq, level * 0.7, decay * 0.5, { type: "square", attack: 0.001 });
  partial(e, out, at + 0.08, freq, level * 0.24, decay * 0.45, { type: "square", attack: 0.001 });
}

/** The console's triangle channel for long notes, with a square octave on the attack. */
function chipLead(e: Engine, out: AudioNode, at: number, freq: number, level: number, pan?: number, linger = 1) {
  const ring = ringFor(freq, 2.2) * linger;
  const side = placed(e, out, pan ?? sideOf(freq));
  partial(e, side, at, freq, level * 1.2, ring, { type: "triangle", attack: 0.002 });
  partial(e, side, at, freq * 2, level * 0.14, ring * 0.2, { type: "square", attack: 0.001 });
}

/** Triangle-wave bass with its octave below, no filter: the console had none. */
function chipBass(e: Engine, out: AudioNode, at: number, freq: number, level: number, length: number) {
  partial(e, out, at, freq, level * 1.4, length, { type: "triangle", attack: 0.03 });
  partial(e, out, at, freq / 2, level * 0.6, length, { type: "triangle", attack: 0.05 });
}

const chip: Kit = {
  name: "chip",
  room: { seconds: 0.6, tone: 6000, send: 0.35 },
  noise: "crushed",
  air: 0.45,
  blip: { type: "square", level: 0.22 },
  mallet: chipMallet,
  chime: chipChime,
  marimba: chipLead,
  bloom: chipBass,
  glow: (e, out, at, freqs, light) => chord(e, out, at, freqs, { ...light, level: light.level * 0.6 }, "square"),
};

export const KITS: Record<KitName, Kit> = { wood, glass, felt, chip };
