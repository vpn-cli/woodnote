// The engine and the building blocks the kits play with: notes, breaths of air, swells and rooms.
import type { KitName } from "./settings.js";

/* Chance */

// Every random choice a sound makes goes through `random`, so a render can be made the same each time.
let source = Math.random;

/** A number from 0 to 1, from Math.random, or from a seed inside `seeded`. */
export const random = () => source();

/** Mulberry32: a small generator whose whole sequence a 32-bit seed fixes. */
function sequence(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Runs `make` with every random choice drawn from `seed`, so it comes out the same each time. */
export function seeded<T>(seed: number | undefined, make: () => T): T {
  if (seed === undefined) return make();
  const before = source;
  source = sequence(seed);
  try {
    return make();
  } finally {
    source = before;
  }
}

/** A little drift, so a sound heard twenty times in a row is never quite the same twice. */
export const drift = (amount: number) => 1 + (random() * 2 - 1) * amount;

/* The engine */

/** The level at full volume, under the limiter's make-up gain. */
export const MASTER = 0.68;

export interface Engine {
  ctx: BaseAudioContext;
  kit: Kit;
  master: GainNode;
  dry: AudioNode;
  room: AudioNode;
  noise: AudioBuffer;
  /** The room's reverb, emptied when the engine is retired. */
  reverb: ConvolverNode;
  /** The sources still to play or playing, on a live engine, so stopping it can cut them short. */
  sources: Set<AudioScheduledSourceNode> | null;
}

export interface Light {
  length: number;
  level: number;
  from: number;
  to: number;
  peak?: number;
}

/**
 * A kit: the same sounds played on other instruments, in a room of its own. Every instrument
 * takes a frequency, so the key and scale stay the tuning's business.
 */
export interface Kit {
  name: KitName;
  room: {
    /** How long the room rings. */
    seconds: number;
    /** How dark the room is: the cutoff of the filter over it, in hertz. */
    tone: number;
    /** How much more or less of each sound goes to the room than its recipe asks. */
    send: number;
  };
  /** "white" noise, or "crushed": coarse steps, like an old game console. */
  noise: "white" | "crushed";
  /** How loud untuned air is: ticks, clicks and swishes. */
  air: number;
  /** The waveform and level of short untuned blips, such as the body of a key press. */
  blip: { type: OscillatorType; level: number };
  /** A short struck note. */
  mallet(e: Engine, out: AudioNode, at: number, freq: number, level: number, decay?: number): void;
  /** A bright, ringing note. `ratio` and `brightness` shape it on kits that use them. */
  chime(
    e: Engine,
    out: AudioNode,
    at: number,
    freq: number,
    level: number,
    decay?: number,
    ratio?: number,
    brightness?: number
  ): void;
  /** A long note for phrases, placed by its pitch unless `pan` is given. `linger` lets it ring on. */
  marimba(e: Engine, out: AudioNode, at: number, freq: number, level: number, pan?: number, linger?: number): void;
  /** A deep, soft swell of bass. */
  bloom(e: Engine, out: AudioNode, at: number, freq: number, level: number, length: number): void;
  /** A held chord under a filter that opens or closes. */
  glow(e: Engine, out: AudioNode, at: number, freqs: number[], light: Light): void;
}

function whiteNoise(ctx: BaseAudioContext) {
  const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = random() * 2 - 1;
  return buffer;
}

/** Noise in coarse steps that each hold for a few samples, as an old console's noise channel did. */
function crushedNoise(ctx: BaseAudioContext) {
  const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let value = 0;
  for (let i = 0; i < data.length; i++) {
    if (i % 6 === 0) value = random() < 0.5 ? -0.8 : 0.8;
    data[i] = value;
  }
  return buffer;
}

/** A room: stereo noise that fades out and darkens as it fades. */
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
      low = low * smoothing + (random() * 2 - 1) * (1 - smoothing);
      data[i] = low * Math.pow(1 - t, 2.6);
    }
  }
  return impulse;
}

/** Each context's rooms and noise, so an engine built again on it, after a stop, doesn't make them again. */
const made = new WeakMap<BaseAudioContext, Map<string, AudioBuffer>>();

function madeOnce(ctx: BaseAudioContext, key: string, make: () => AudioBuffer) {
  let buffers = made.get(ctx);
  if (!buffers) made.set(ctx, (buffers = new Map()));
  let buffer = buffers.get(key);
  if (!buffer) buffers.set(key, (buffer = make()));
  return buffer;
}

/** `live` is for an engine that plays to the speakers, which a stop can cut short; a render's isn't. */
export function buildEngine(ctx: BaseAudioContext, kit: Kit, level: number, live = false): Engine {
  // A limiter, so a burst of quick presses never gets loud. Its automatic make-up gain is
  // taken back by the master level.
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -6;
  limiter.knee.value = 6;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.1;
  // A new limiter in Chrome starts fully pressed down and lets go over its release, holding the first
  // sound 5 to 12 dB down: the first press on a page, or the first after a kit changes. For its first
  // 100 ms it is slow to press down and quick to let go, so nothing in that time is held under it.
  // (0.001, not 0, in case a browser divides by it.)
  const now = ctx.currentTime;
  limiter.attack.setValueAtTime(1, now);
  limiter.attack.setValueAtTime(0.002, now + 0.1);
  limiter.release.setValueAtTime(0.001, now);
  limiter.release.setValueAtTime(0.1, now + 0.1);
  const master = ctx.createGain();
  master.gain.value = level;
  limiter.connect(master).connect(ctx.destination);

  const dry = ctx.createGain();
  dry.connect(limiter);

  const reverb = ctx.createConvolver();
  reverb.buffer = madeOnce(ctx, `room ${kit.name}`, () => roomImpulse(ctx, kit.room.seconds));
  const darken = ctx.createBiquadFilter();
  darken.type = "lowpass";
  darken.frequency.value = kit.room.tone;
  const room = ctx.createGain();
  room.connect(reverb).connect(darken).connect(limiter);

  const noise = madeOnce(ctx, `noise ${kit.noise}`, () => (kit.noise === "crushed" ? crushedNoise(ctx) : whiteNoise(ctx)));
  return { ctx, kit, master, dry, room, noise, reverb, sources: live ? new Set() : null };
}

/** Keeps `source` on a live engine until it ends. */
function track<T extends AudioScheduledSourceNode>(e: Engine, source: T): T {
  const sources = e.sources;
  if (sources) {
    sources.add(source);
    source.addEventListener("ended", () => sources.delete(source));
  }
  return source;
}

/** An oscillator for `e`, which stopping `e` cuts short. */
export const oscillator = (e: Engine) => track(e, e.ctx.createOscillator());

/** A player of `e`'s noise, which stopping `e` cuts short. */
function noiseSource(e: Engine) {
  const source = track(e, e.ctx.createBufferSource());
  source.buffer = e.noise;
  return source;
}

/**
 * Fades out everything `e` is playing over `fade` seconds and lets it go: quick, but not a click. Notes
 * it has scheduled for later never start.
 */
export function retire(e: Engine, fade = 0.03) {
  const now = e.ctx.currentTime;
  const gain = e.master.gain;
  gain.cancelScheduledValues(now);
  gain.setValueAtTime(gain.value, now);
  gain.linearRampToValueAtTime(0, now + fade);
  for (const source of e.sources ?? []) {
    try {
      source.stop(now + fade);
    } catch {
      // Already stopped, in a browser that doesn't take a second stop.
    }
  }
  e.sources?.clear();
  setTimeout(() => {
    e.master.disconnect();
    // A reverb holds megabytes outside the JavaScript heap, which the garbage collector doesn't count,
    // so a page that stops sounds often could run out of memory long before it collects the old ones.
    e.reverb.buffer = null;
  }, fade * 1000 + 50);
}

/** One sound's way out: placed left or right, with some of it sent to the room. */
export function voice(e: Engine, pan: number, room: number): GainNode {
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

/** A path to `out` placed left or right of centre. */
export function placed(e: Engine, out: AudioNode, pan: number): AudioNode {
  if (pan === 0 || typeof e.ctx.createStereoPanner !== "function") return out;
  const panner = e.ctx.createStereoPanner();
  panner.pan.value = pan;
  panner.connect(out);
  return panner;
}

/* Building blocks */

export function envelope(param: AudioParam, at: number, peak: number, attack: number, decay: number) {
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

export interface PartialShape {
  type?: OscillatorType;
  /** Seconds to reach full level. */
  attack?: number;
  /** A frequency to slide to over the decay. */
  glideTo?: number;
}

/** One oscillator: struck, then falling away over `decay` seconds. */
export function partial(
  e: Engine,
  out: AudioNode,
  at: number,
  freq: number,
  level: number,
  decay: number,
  { type = "sine", attack = 0.003, glideTo }: PartialShape = {}
) {
  const osc = oscillator(e);
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, at + decay);
  const amp = e.ctx.createGain();
  amp.gain.value = 0;
  envelope(amp.gain, at, level, attack, decay);
  osc.connect(amp).connect(out);
  osc.start(at);
  // A slower attack than the usual 3 ms pushes the stop back by the difference, so the default
  // stops where it always has.
  osc.stop(at + decay * 1.25 + 0.01 + Math.max(0, attack - 0.003));
}

/** A sine, struck. */
export function tone(e: Engine, out: AudioNode, at: number, freq: number, level: number, decay: number, glideTo?: number) {
  partial(e, out, at, freq, level, decay, { glideTo });
}

/** A short untuned blip, in the kit's own waveform: the body of a tap or a key. */
export function blip(e: Engine, out: AudioNode, at: number, freq: number, level: number, decay: number, glideTo?: number) {
  partial(e, out, at, freq, level * e.kit.blip.level, decay, { type: e.kit.blip.type, glideTo });
}

/** A short breath of filtered noise: a tick, a click, a key. */
export function air(
  e: Engine,
  out: AudioNode,
  at: number,
  freq: number,
  q: number,
  length: number,
  level: number
) {
  const source = noiseSource(e);
  const filter = e.ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = freq;
  filter.Q.value = q;
  const amp = e.ctx.createGain();
  amp.gain.value = 0;
  envelope(amp.gain, at, level * e.kit.air, 0.001, length);
  source.connect(filter).connect(amp).connect(out);
  source.start(at, random() * 0.8, length * 1.3);
}

export interface Sweep {
  from: number;
  to: number;
  length: number;
  level: number;
  q?: number;
  peak?: number;
  pan?: [number, number];
}

/** Air moving past: noise through a band-pass that sweeps while it swells and falls away. */
export function swish(e: Engine, out: AudioNode, at: number, { from, to, length, level, q = 0.8, peak = 0.5, pan }: Sweep) {
  const source = noiseSource(e);
  source.loop = true;
  const filter = e.ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.Q.value = q;
  filter.frequency.setValueAtTime(from, at);
  filter.frequency.exponentialRampToValueAtTime(to, at + length);
  const amp = e.ctx.createGain();
  amp.gain.value = 0;
  amp.gain.setValueCurveAtTime(swell(peak, level * e.kit.air), at, length);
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
  source.start(at, random() * 0.5);
  source.stop(at + length + 0.02);
}

/** Frequency modulation: a tine or a bell, bright at the strike and purer as it rings. */
export function fm(
  e: Engine,
  out: AudioNode,
  at: number,
  freq: number,
  level: number,
  decay: number,
  ratio: number,
  brightness: number
) {
  const carrier = oscillator(e);
  carrier.frequency.value = freq;
  const modulator = oscillator(e);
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

/** A held chord of detuned pairs under a filter that opens or closes, like the light changing in a room. */
export function chord(
  e: Engine,
  out: AudioNode,
  at: number,
  freqs: number[],
  { length, level, from, to, peak = 0.4 }: Light,
  type: OscillatorType = "triangle"
) {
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
      const osc = oscillator(e);
      osc.type = type;
      osc.frequency.value = freq;
      osc.detune.value = cents;
      osc.connect(filter);
      osc.start(at);
      osc.stop(at + length + 0.02);
    }
  }
}

/**
 * A deep, soft swell of bass. A low note settles onto its pitch, bright for a moment and then only
 * warm, as a filter closes over its harmonics: those harmonics are what a laptop or a phone can play,
 * so the bass is still heard there. An octave under it is for headphones and bigger speakers.
 */
export function bass(
  e: Engine,
  out: AudioNode,
  at: number,
  freq: number,
  level: number,
  length: number,
  harmonics: [number, number, number] = [1, 0.22, 0.06]
) {
  const real = new Float32Array([0, 0, 0, 0, 0]);
  const imag = new Float32Array([0, ...harmonics, 0]);
  const body = oscillator(e);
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

  const sub = oscillator(e);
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
