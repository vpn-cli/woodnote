// Sounds as audio files, for what can't run Web Audio: apps, games, video. Rendered the way a page
// plays them, trimmed to where they fall silent, and written as WAV, which every platform reads.
import { main } from "./main.js";
import { seedOf, type PlayableSound } from "./sounds.js";
import { random, seeded } from "./synth.js";
import { insideOf, type Woodnote } from "./woodnote.js";

/** The sounds whose note follows `step`, with how many different notes each has. */
export const STEPS: Readonly<Record<string, number>> = { select: 7, slide: 11, "page-in": 5 };

/** Audio to write: an `AudioBuffer`, or anything shaped like one. */
export type AudioData = Pick<AudioBuffer, "numberOfChannels" | "sampleRate" | "length" | "getChannelData">;

/**
 * A WAV file's bytes, ready for `new Blob([bytes])`, `new Response(bytes)` or `writeFile`. Written this way
 * rather than as `Uint8Array<ArrayBuffer>` so that TypeScript before 5.7 reads it too.
 */
export type WavBytes = Uint8Array & { readonly buffer: ArrayBuffer };

export interface WavOptions {
  /** 16 (default), 24, or 32 for floating point. 16-bit is dithered, so quiet tails fade out smoothly. */
  bitDepth?: 16 | 24 | 32;
  /** What to multiply every sample by. Default 1, as loud as a page plays it. */
  gain?: number;
  /** A number that fixes the 16-bit dither, so the same audio makes the same file. */
  seed?: number;
}

export interface ExportOptions extends WavOptions {
  /** The step to play it at, which picks the note for `select`, `slide` and `page-in`. Default 0. */
  step?: number;
  /** Samples per second. Default 48000. */
  sampleRate?: number;
  /**
   * A number that fixes every random choice in the sound and its dither, so it exports the same file
   * each time. Without one, each export is a little different, as each press on a page is.
   */
  seed?: number;
  /** The woodnote whose kit, key, scale and sounds to use, from createWoodnote. Default: the page's own. */
  woodnote?: Woodnote;
}

/** How far under its peak a sound has fallen when its file ends: 60 dB. */
const TAIL = 1e-3;
/** The fade over a file's last 10 ms, so the cut can't click. */
const FADE = 0.01;
/** The longest a file can be. */
const LONGEST = 30;

/**
 * Renders a sound for a file: from its first sample to where it has fallen 60 dB under its peak.
 * A sound still ringing at the end is rendered again for twice as long.
 */
export async function renderForFile(
  name: PlayableSound,
  step: number,
  rate: number,
  seed?: number,
  woodnote: Woodnote = main
): Promise<AudioData> {
  if (!woodnote.hasSound(name)) throw new Error(`woodnote: there is no sound called ${JSON.stringify(name)}.`);
  const { renderAt } = insideOf(woodnote);
  for (let seconds = 3; ; seconds *= 2) {
    const buffer = await renderAt(name, { step, seed }, Math.min(seconds, LONGEST), rate, 0);
    const channels = [buffer.getChannelData(0), buffer.getChannelData(1)];
    let peak = 0;
    for (const data of channels) for (const sample of data) peak = Math.max(peak, Math.abs(sample));
    let end = 0;
    for (const data of channels) {
      for (let i = data.length - 1; i >= end; i--) {
        if (Math.abs(data[i]) > peak * TAIL) {
          end = i + 1;
          break;
        }
      }
    }
    if (end > buffer.length - rate * 0.05 && seconds < LONGEST) continue;
    const fade = Math.min(end, Math.round(rate * FADE));
    const parts = channels.map((data) => {
      const part = data.slice(0, end);
      for (let i = 0; i < fade; i++) part[end - 1 - i] *= i / fade;
      return part;
    });
    return { numberOfChannels: 2, sampleRate: rate, length: end, getChannelData: (channel) => parts[channel] };
  }
}

/** Encodes audio as a WAV file: PCM at 16 or 24 bits, or floating point at 32. */
export function encodeWav(audio: AudioData, { seed, ...options }: WavOptions = {}): WavBytes {
  return seeded(seedOf(seed), () => encode(audio, options));
}

function encode(audio: AudioData, { bitDepth = 16, gain = 1 }: WavOptions): WavBytes {
  if (bitDepth !== 16 && bitDepth !== 24 && bitDepth !== 32) {
    throw new RangeError(`woodnote: bitDepth is 16, 24 or 32, not ${String(bitDepth)}.`);
  }
  const channels = audio.numberOfChannels;
  const frames = audio.length;
  const width = bitDepth / 8;
  const size = frames * channels * width;
  const file = new Uint8Array(44 + size);
  const view = new DataView(file.buffer);
  const text = (at: number, value: string) => {
    for (let i = 0; i < value.length; i++) file[at + i] = value.charCodeAt(i);
  };
  text(0, "RIFF");
  view.setUint32(4, 36 + size, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, bitDepth === 32 ? 3 : 1, true); // 3 is floating point, 1 is PCM
  view.setUint16(22, channels, true);
  view.setUint32(24, audio.sampleRate, true);
  view.setUint32(28, audio.sampleRate * channels * width, true);
  view.setUint16(32, channels * width, true);
  view.setUint16(34, bitDepth, true);
  text(36, "data");
  view.setUint32(40, size, true);

  const data = Array.from({ length: channels }, (_, channel) => audio.getChannelData(channel));
  const top = bitDepth === 16 ? 32767 : 8388607;
  let at = 44;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < channels; c++) {
      const sample = data[c][i] * gain;
      if (bitDepth === 32) {
        view.setFloat32(at, sample, true);
      } else {
        // Triangular dither of one step at 16 bits, so a quiet tail fades into soft noise rather than breaking up.
        const dither = bitDepth === 16 ? random() - random() : 0;
        const value = Math.max(-top - 1, Math.min(top, Math.round(sample * top + dither)));
        if (bitDepth === 16) view.setInt16(at, value, true);
        else {
          file[at] = value & 255;
          file[at + 1] = (value >> 8) & 255;
          file[at + 2] = (value >> 16) & 255;
        }
      }
      at += width;
    }
  }
  return file;
}

/**
 * Renders a sound as a WAV file, in the kit, key and scale in use: as loud as a page plays it, from its
 * first sample to where it falls silent. Works in a browser, or in Node with a Web Audio implementation.
 */
export async function exportSound(
  name: PlayableSound,
  { step = 0, sampleRate = 48000, seed, woodnote = main, ...wav }: ExportOptions = {}
) {
  const fixed = seedOf(seed);
  return encodeWav(await renderForFile(name, step, sampleRate, fixed, woodnote), { ...wav, seed: fixed });
}
