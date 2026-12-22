import { main } from "./main.js";
import { isSoundUnlocked } from "./page.js";
import type { Woodnote } from "./woodnote.js";

// The page's own woodnote. Each function is one of its methods, which need no `this`.

/** Plays a sound, if sounds are on. */
export const playSound: Woodnote["playSound"] = main.playSound;
/** Stops every sound that is playing, over 30 ms. Sounds played after it are heard as usual. */
export const stopSounds: Woodnote["stopSounds"] = main.stopSounds;
/**
 * Gets sound ready ahead of one that has to be on time: builds the engine, and starts audio if the
 * browser would let it yet. Call it at a quiet moment, or inside a press for a sound that comes after a
 * wait, such as a reply from the network. `force` does it even with sounds off. attachSounds does this
 * on every press, so most pages never need it.
 */
export const prepareSound: Woodnote["prepareSound"] = main.prepareSound;
/**
 * Turns sounds on or off, remembers the choice and returns it. Turning on plays "sound-on"; turning
 * off stops whatever is playing and plays "sound-off", so the visitor hears it go.
 */
export const toggleSound: Woodnote["toggleSound"] = main.toggleSound;
/** Whether sounds are on: the visitor's choice, or `defaultOn` until they make one. */
export const isSoundEnabled: Woodnote["isSoundEnabled"] = main.isSoundEnabled;
/** Turns sounds on or off and remembers the choice. Plays nothing: see `toggleSound` for that. */
export const setSoundEnabled: Woodnote["setSoundEnabled"] = main.setSoundEnabled;
/** Calls `listener` whenever sounds are turned on or off. Returns a function that stops it. */
export const onSoundChange: Woodnote["onSoundChange"] = main.onSoundChange;
/** Changes the settings given; the rest keep their value. */
export const configureSound: Woodnote["configureSound"] = main.configureSound;
/** The settings in use now. */
export const getSoundConfig: Woodnote["getSoundConfig"] = main.getSoundConfig;
/** Whether a sound by this name can be played: a built-in one, or one defined. */
export const hasSound: Woodnote["hasSound"] = main.hasSound;
/** Renders one sound offline, to check its level and length without a speaker. It starts 10 ms in. */
export const renderSound: Woodnote["renderSound"] = main.renderSound;

/** @deprecated Use `prepareSound`, which now does the same, from a press or not. */
export const primeSound = prepareSound;
/** @deprecated Use `playSound(name, { waitMs })`, which does the same. */
export function playOnArrival(name: Parameters<Woodnote["playSound"]>[0], waitMs: number) {
  playSound(name, { waitMs });
}
/** @deprecated Use `isSoundUnlocked`, the same thing under a clearer name. */
export const isSoundLive = isSoundUnlocked;

export { isSoundUnlocked };
export { createWoodnote } from "./woodnote.js";
export type { Woodnote } from "./woodnote.js";
export { SOUND_NAMES, isSoundName } from "./sounds.js";
export type { SoundName, SoundOptions, RenderOptions, PlayableSound, CustomSounds } from "./sounds.js";
export { defineSound } from "./define.js";
export { exportSound, encodeWav } from "./export.js";
export type { ExportOptions, WavOptions, AudioData } from "./export.js";
export type {
  DefinedSound,
  SoundRecipe,
  SoundTools,
  PartOptions,
  MalletOptions,
  ChimeOptions,
  MarimbaOptions,
  BloomOptions,
  GlowOptions,
  AirOptions,
  SwishOptions,
  BlipOptions,
} from "./define.js";
export { KIT_NAMES, KEY_NAMES, SCALE_NAMES } from "./settings.js";
export type { SoundConfig, KitName, KeyName, ScaleName } from "./settings.js";
export { attachSounds } from "./attach.js";
export type { AttachOptions } from "./attach.js";
export { bindSoundToggle } from "./toggle.js";
export type { SoundToggleOptions } from "./toggle.js";
export { cueFor, slideStep } from "./cues.js";
export type { Cue } from "./cues.js";
