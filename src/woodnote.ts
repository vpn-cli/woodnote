// A woodnote: sounds with settings of their own. A page's sounds come from the one made when the
// package loads, which the functions woodnote exports use. createWoodnote makes another, for a widget or
// a part of a page that should sound different, or remember its own choice. Every woodnote on a page
// plays through the page's one audio context.

import { defineIn, definedSounds, toolsFor, type Defined, type DefinedSound, type SoundRecipe } from "./define.js";
import { KITS } from "./kits.js";
import { audioContext, isLive, restLater, wake } from "./page.js";
import { createSettings, type SoundConfig } from "./settings.js";
import {
  RECIPES,
  isSoundName,
  seedOf,
  type PlayableSound,
  type RenderOptions,
  type SoundName,
  type SoundOptions,
} from "./sounds.js";
import { MASTER, buildEngine, retire, seeded, voice, type Engine } from "./synth.js";
import { inTuning } from "./tuning.js";

/** A set of sounds with its own settings. The functions woodnote exports are those of the page's own. */
export interface Woodnote {
  /** Plays a sound, if sounds are on. */
  playSound(name: PlayableSound, options?: SoundOptions): void;
  /** Stops every sound this woodnote is playing, over 30 ms. Sounds played after it are heard as usual. */
  stopSounds(): void;
  /**
   * Gets sound ready ahead of one that has to be on time: builds the engine, and starts audio if the
   * browser would let it yet. `force` does it even with sounds off.
   */
  prepareSound(force?: boolean): void;
  /** Turns sounds on or off with `sound-on` or `sound-off`, remembers the choice and returns it. */
  toggleSound(): boolean;
  /** Whether sounds are on: the visitor's choice, or `defaultOn` until they make one. */
  isSoundEnabled(): boolean;
  /** Turns sounds on or off and remembers the choice. Plays nothing; turning off stops what is playing. */
  setSoundEnabled(on: boolean): void;
  /** Calls `listener` whenever sounds are turned on or off. Returns a function that stops it. */
  onSoundChange(listener: (on: boolean) => void): () => void;
  /** Changes the settings given; the rest keep their value. */
  configureSound(config: SoundConfig): void;
  /** The settings in use now. */
  getSoundConfig(): Required<SoundConfig>;
  /**
   * Makes a sound of your own for this woodnote only. It takes the place of a sound by the same name
   * defined for every woodnote, or built in.
   */
  defineSound<Name extends string>(name: Name, recipe: SoundRecipe): DefinedSound<Name>;
  /** Whether a sound by this name can be played here. */
  hasSound(name: string): name is PlayableSound;
  /** Renders a sound offline, to measure it without a speaker. It starts 10 ms in. */
  renderSound(name: PlayableSound, options?: RenderOptions, seconds?: number): Promise<AudioBuffer>;
}

interface Inside {
  /** Renders `name` into `seconds` of stereo at `rate`, starting `lead` seconds before the sound does. */
  renderAt(name: PlayableSound, options: RenderOptions, seconds: number, rate: number, lead: number): Promise<AudioBuffer>;
}

const inside = new WeakMap<Woodnote, Inside>();

/** What woodnote's own modules reach that a page doesn't. */
export function insideOf(woodnote: Woodnote): Inside {
  const found = inside.get(woodnote);
  if (!found) throw new TypeError("woodnote: that isn't a woodnote. Make one with createWoodnote().");
  return found;
}

/** Whether `value` is a woodnote made by createWoodnote. */
export function isWoodnote(value: unknown): value is Woodnote {
  return typeof value === "object" && value !== null && inside.has(value as Woodnote);
}

/** The sounds of a key press, which come quickly when someone types fast. */
const KEY_SOUNDS = new Set<string>(["key", "key-miss", "key-space", "key-back"]);

/** How long a sound asked for while the browser holds audio may wait for it. Any later, it is stale. */
const FRESH_MS = 500;

/** The longest wait a timer can count; past it, setTimeout fires at once. */
const LONGEST_WAIT = 2 ** 31 - 1;

/** Names already reported as unknown, so each is reported once. */
const unknown = new Set<string>();

/** Makes a woodnote with settings of its own. Fields of `config` left out take their defaults. */
export function createWoodnote(config: SoundConfig = {}): Woodnote {
  let engine: Engine | null = null;
  const own = new Map<string, Defined>();
  const lastPlayed = new Map<string, number>();
  /** Sounds waiting for audio to start, each with what calls it off. */
  const waiting = new Set<() => void>();
  const level = () => MASTER * settings.get().volume;

  const settings = createSettings({
    // Turning sounds off silences what is already playing, not only what comes next.
    off: () => stopSounds(),
    // A new kit's sounds start on a new engine; what the old one is still ringing fades out now. A sound
    // still waiting for audio to start plays in the new kit.
    kit: () => retireEngine(),
    // A new volume reaches sounds already playing, as a knob would.
    volume: () => {
      if (!engine) return;
      const gain = engine.master.gain;
      const now = engine.ctx.currentTime;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(gain.value, now);
      gain.setTargetAtTime(level(), now, 0.01);
    },
  });
  settings.configure(config);

  function hasSound(name: string): name is PlayableSound {
    return own.has(name) || definedSounds.has(name) || isSoundName(name);
  }

  /** Whether `name` can be played; reported once if it can't, rather than breaking whatever played it. */
  function known(name: string): name is PlayableSound {
    if (hasSound(name)) return true;
    if (!unknown.has(name)) {
      unknown.add(name);
      console.warn(`woodnote: there is no sound called ${JSON.stringify(name)}. Define it with defineSound, or use one of SOUND_NAMES.`);
    }
    return false;
  }

  /** Lays out `name` on `e`, starting at `at`, in this woodnote's key and scale. */
  function layOut(e: Engine, name: PlayableSound, at: number, { x, step = 0, volume }: SoundOptions) {
    const mine = own.get(name) ?? definedSounds.get(name);
    const recipe = mine ?? RECIPES[name as SoundName];
    const pan = x === undefined ? 0 : (Math.min(1, Math.max(0, x)) * 2 - 1) * 0.5;
    const place = Math.max(0, Math.round(step));
    const out = voice(e, pan, recipe.room * e.kit.room.send);
    if (volume !== undefined) out.gain.value = Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : 1;
    const { key, scale } = settings.get();
    inTuning({ key, scale }, () => {
      if (!mine) return RECIPES[name as SoundName].play(e, out, at, place);
      try {
        mine.play(toolsFor(e, out, at, place));
      } catch (error) {
        console.error(`woodnote: the sound "${name}" couldn't play.`, error);
      }
    });
  }

  function retireEngine() {
    if (!engine) return;
    retire(engine);
    // The next sound starts on a fresh engine.
    engine = null;
  }

  function stopSounds() {
    // Sounds still waiting for audio to start are called off too, or they would play on the first press.
    for (const cancel of [...waiting]) cancel();
    retireEngine();
  }

  /**
   * The engine, built on the page's audio context when there is none, and built again when the kit
   * changes. `wakeUp` asks the browser to start audio, once it would.
   */
  function liveEngine(wakeUp = true): Engine | null {
    const ctx = audioContext();
    if (!ctx) return null;
    const kit = KITS[settings.get().kit];
    if (!engine || engine.kit !== kit || engine.ctx !== ctx) {
      // Sounds still ringing in the old kit's room fade out with it.
      if (engine) retire(engine);
      engine = buildEngine(ctx, kit, level(), true);
    }
    if (wakeUp) wake();
    return engine;
  }

  function prepareSound(force = false) {
    if (settings.isEnabled() || force) liveEngine();
  }

  /**
   * Plays `name` now if the browser is letting the page make sound, or as soon as it does if that comes
   * within `waitMs`, and otherwise not at all. Audio on a context the browser is holding would wait in
   * line and play late, all of it at once, on the visitor's first press.
   */
  function playWhenLive(name: PlayableSound, options: SoundOptions, waitMs: number) {
    const play = () => {
      // The engine now, which a kit change or a stop may have replaced while this waited.
      const e = settings.isEnabled() || options.force ? liveEngine(false) : null;
      if (!e) return;
      layOut(e, name, e.ctx.currentTime + 0.004, options);
      restLater();
    };
    const ctx = audioContext();
    if (!ctx) return;
    if (isLive(ctx)) return play();
    let ticking: ReturnType<typeof setTimeout> | undefined;
    const hear = () => {
      if (ctx.state !== "running") return;
      ctx.removeEventListener("statechange", hear);
      clearTimeout(timer);
      // WebKit says audio is running a moment before its clock moves, and can lose a sound scheduled in
      // that moment: wait for the clock to tick, for no more than 100 ms.
      const from = ctx.currentTime;
      const since = performance.now();
      const tick = () => {
        if (ctx.currentTime > from || performance.now() - since > 100) {
          waiting.delete(cancel);
          play();
        } else ticking = setTimeout(tick, 4);
      };
      ticking = setTimeout(tick, 4);
    };
    const cancel = () => {
      waiting.delete(cancel);
      clearTimeout(timer);
      clearTimeout(ticking);
      ctx.removeEventListener("statechange", hear);
    };
    // Infinity waits until audio starts, however long that takes.
    const timer = waitMs === Infinity ? undefined : setTimeout(cancel, Math.min(waitMs, LONGEST_WAIT));
    waiting.add(cancel);
    ctx.addEventListener("statechange", hear);
  }

  function playSound(name: PlayableSound, options: SoundOptions = {}) {
    if (!known(name) || (!settings.isEnabled() && !options.force)) return;
    if (!liveEngine()) return;
    // The same sound twice within a blink is one press heard twice: keep the first. Timed by the wall
    // clock, since the audio clock stands still while the browser holds audio.
    // A note at another step is another press: an arrow key held down in a list moves the choice on.
    const now = performance.now();
    const gap = KEY_SOUNDS.has(name) ? 12 : 40;
    const press = `${name} ${options.step ?? 0}`;
    if (now - (lastPlayed.get(press) ?? -Infinity) < gap) return;
    lastPlayed.set(press, now);
    const waitMs = options.waitMs;
    playWhenLive(name, options, typeof waitMs === "number" && waitMs >= 0 ? waitMs : FRESH_MS);
  }

  function toggleSound(): boolean {
    const next = !settings.isEnabled();
    settings.setEnabled(next);
    playSound(next ? "sound-on" : "sound-off", { force: true });
    return next;
  }

  async function renderAt(name: PlayableSound, options: RenderOptions, seconds: number, rate: number, lead: number) {
    if (typeof OfflineAudioContext === "undefined") {
      throw new Error(
        "woodnote: rendering needs Web Audio, which this place doesn't have. In Node, install node-web-audio-api and first set globalThis.OfflineAudioContext = (await import(\"node-web-audio-api\")).OfflineAudioContext."
      );
    }
    const ctx = new OfflineAudioContext(2, Math.ceil(rate * seconds), rate);
    // Everything random is chosen while the sound is laid out, before rendering starts.
    seeded(seedOf(options.seed), () => {
      const e = buildEngine(ctx, KITS[settings.get().kit], level());
      if (known(name)) layOut(e, name, lead, options);
    });
    return ctx.startRendering();
  }

  const woodnote: Woodnote = {
    playSound,
    stopSounds,
    prepareSound,
    toggleSound,
    isSoundEnabled: settings.isEnabled,
    setSoundEnabled: settings.setEnabled,
    onSoundChange: settings.onChange,
    configureSound: settings.configure,
    getSoundConfig: settings.get,
    defineSound: (name, recipe) => defineIn(own, name, recipe),
    hasSound,
    // Long enough by default for the whole of any sound: `landing` rings for about 11 seconds, the rest under 4.
    renderSound: (name, options = {}, seconds = name === "landing" ? 11 : 4) => renderAt(name, options, seconds, 44100, 0.01),
  };
  inside.set(woodnote, { renderAt });
  return woodnote;
}
