// Whether sounds play, how loud they are, how they are tuned and where the visitor's choice is
// remembered. Every woodnote has settings of its own. The visitor's choice is shared by every woodnote
// that remembers it under the same storage key: in other tabs of the site, and on the same page, even
// one from another copy of the package.

/** The instruments a kit plays its sounds on. */
export const KIT_NAMES = ["wood", "glass", "felt", "chip"] as const;
export type KitName = (typeof KIT_NAMES)[number];

/** Every key, with both spellings of the black keys. */
export const KEY_NAMES = [
  "C",
  "C#",
  "Db",
  "D",
  "D#",
  "Eb",
  "E",
  "F",
  "F#",
  "Gb",
  "G",
  "G#",
  "Ab",
  "A",
  "A#",
  "Bb",
  "B",
] as const;
export type KeyName = (typeof KEY_NAMES)[number];

/** Five-note scales only, so any two sounds, together or one after the other, still agree. */
export const SCALE_NAMES = ["major", "minor", "suspended"] as const;
export type ScaleName = (typeof SCALE_NAMES)[number];

export interface SoundConfig {
  /** The localStorage key that remembers the visitor's choice. `null` remembers nothing. Default `"woodnote"`. */
  storageKey?: string | null;
  /** Overall loudness, from 0 to 1. Default 1. */
  volume?: number;
  /** The instruments: `"wood"` (default), `"glass"`, `"felt"` or `"chip"`. */
  kit?: KitName;
  /** The key every tuned sound is in. Default `"D"`. */
  key?: KeyName;
  /** `"major"` (default), `"minor"` or `"suspended"`, all pentatonic. */
  scale?: ScaleName;
  /**
   * Whether sounds are on for a visitor who hasn't turned them on or off yet. Default `true`. With
   * `false`, nothing plays until the visitor turns sounds on, and a choice they made before is kept.
   */
  defaultOn?: boolean;
}

/** One woodnote's settings. */
export interface Settings {
  configure(config: SoundConfig): void;
  get(): Required<SoundConfig>;
  isEnabled(): boolean;
  setEnabled(on: boolean): void;
  onChange(listener: (on: boolean) => void): () => void;
}

export interface SettingsHooks {
  /** Called when sounds go off, before any listener hears it. */
  off?: () => void;
  /** Called when the volume changes. */
  volume?: () => void;
  /** Called when the kit changes. */
  kit?: () => void;
}

/** The event that tells every woodnote on the page, from any copy of the package, that a choice changed. */
const SAME_PAGE = "woodnote:choice";

interface ChoiceDetail {
  key: string;
  on: boolean;
  from: unknown;
}

/** One woodnote's settings, as the page's listeners reach them. */
interface Follower {
  stored(event: StorageEvent): void;
  chose(detail: ChoiceDetail): void;
}

/**
 * Every woodnote's settings that follow the visitor's choice, held weakly: listeners on the window
 * would otherwise keep every woodnote ever made alive, with its sounds, after the page let go of it.
 */
const followers = new Set<{ deref(): Follower | undefined }>();
let listening = false;

/** Has `follower` hear choices made in other tabs and in other woodnotes on this page. */
function followChoices(follower: Follower) {
  if (!listening) {
    listening = true;
    const each = (hear: (f: Follower) => void) => {
      for (const ref of followers) {
        const found = ref.deref();
        if (found) hear(found);
        else followers.delete(ref);
      }
    };
    window.addEventListener("storage", (event) => each((f) => f.stored(event)));
    window.addEventListener(SAME_PAGE, (event) => {
      const detail = (event as CustomEvent<ChoiceDetail>).detail;
      if (detail) each((f) => f.chose(detail));
    });
  }
  // A browser without WeakRef keeps every woodnote, as all of them were kept before.
  followers.add(typeof WeakRef === "function" ? new WeakRef(follower) : { deref: () => follower });
}

/** A sound setting is never worth breaking a page over: an unknown value is reported and skipped. */
function pick<T extends string>(what: string, value: unknown, allowed: readonly T[], current: T): T {
  if ((allowed as readonly unknown[]).includes(value)) return value as T;
  console.warn(`woodnote: unknown ${what} ${JSON.stringify(value)}, keeping "${current}". Use one of: ${allowed.join(", ")}.`);
  return current;
}

export function createSettings(hooks: SettingsHooks = {}): Settings {
  let storageKey: string | null = "woodnote";
  let volume = 1;
  let kit: KitName = "wood";
  let key: KeyName = "D";
  let scale: ScaleName = "major";
  let defaultOn = true;
  // The visitor's choice: true or false once they have made one, null while they haven't, and undefined
  // until storage has been read. It is read the first time it is needed, so a sound played before any
  // setup still respects it.
  let choice: boolean | null | undefined;
  const listeners = new Set<(on: boolean) => void>();
  let watching = false;

  function announce(on: boolean) {
    if (!on) hooks.off?.();
    for (const listener of [...listeners]) listener(on);
  }

  /** Takes `next` as the choice (undefined: read storage again), and announces it if sounds go on or off. */
  function follow(next: boolean | null | undefined) {
    const before = isEnabled();
    choice = next;
    if (isEnabled() !== before) announce(!before);
  }

  /** Follows the choice when it changes in another tab, or in another woodnote on this page. */
  const follower: Follower = {
    stored(event) {
      // Until the choice has been read here, nothing can be showing the old one. A null key means
      // another tab cleared storage.
      if (choice === undefined || storageKey === null || (event.key !== null && event.key !== storageKey)) return;
      try {
        if (event.storageArea !== localStorage) return;
      } catch {
        return;
      }
      follow(undefined);
    },
    chose(detail) {
      if (detail.from === settings || storageKey === null || detail.key !== storageKey) return;
      follow(detail.on === true);
    },
  };

  function watch() {
    if (watching || typeof window === "undefined") return;
    watching = true;
    followChoices(follower);
  }

  function stored(): boolean | null {
    if (storageKey === null) return null;
    const value = localStorage.getItem(storageKey);
    return value === null ? null : value !== "off";
  }

  /** The visitor's choice, or null if they haven't made one, or storage can't say. */
  function readChoice(): boolean | null {
    if (choice === undefined) {
      if (typeof window === "undefined") return null;
      watch();
      try {
        choice = stored();
      } catch {
        // Storage can be blocked (a sandboxed frame, strict privacy settings): there is no choice to read.
        choice = null;
      }
    }
    return choice;
  }

  function isEnabled(): boolean {
    return readChoice() ?? defaultOn;
  }

  function setEnabled(on: boolean) {
    const changed = isEnabled() !== on;
    choice = on;
    if (storageKey !== null) {
      try {
        localStorage.setItem(storageKey, on ? "on" : "off");
      } catch {}
      // The window's own CustomEvent, which its dispatchEvent accepts wherever the page came from.
      const Custom = typeof window === "undefined" ? undefined : window.CustomEvent;
      if (Custom) {
        const detail: ChoiceDetail = { key: storageKey, on, from: settings };
        window.dispatchEvent(new Custom(SAME_PAGE, { detail }));
      }
    }
    if (changed) announce(on);
  }

  function configure(config: SoundConfig) {
    if (config.volume !== undefined) {
      const before = volume;
      volume = Math.min(1, Math.max(0, Number(config.volume) || 0));
      if (volume !== before) hooks.volume?.();
    }
    if (config.kit !== undefined) {
      const before = kit;
      kit = pick("kit", config.kit, KIT_NAMES, kit);
      if (kit !== before) hooks.kit?.();
    }
    if (config.key !== undefined) key = pick("key", config.key, KEY_NAMES, key);
    if (config.scale !== undefined) scale = pick("scale", config.scale, SCALE_NAMES, scale);
    const newKey = config.storageKey !== undefined && config.storageKey !== storageKey;
    const newDefault = config.defaultOn !== undefined && config.defaultOn !== defaultOn;
    if (newKey || newDefault) {
      const before = isEnabled();
      if (newDefault) {
        if (typeof config.defaultOn === "boolean") defaultOn = config.defaultOn;
        else console.warn(`woodnote: defaultOn is true or false, not ${JSON.stringify(config.defaultOn)}; keeping ${defaultOn}.`);
      }
      if (newKey) {
        if (config.storageKey === null || typeof config.storageKey === "string") {
          storageKey = config.storageKey;
          choice = undefined;
        } else {
          console.warn(`woodnote: storageKey is a string or null, not ${JSON.stringify(config.storageKey)}; keeping it.`);
        }
      }
      if (isEnabled() !== before) announce(!before);
    }
  }

  function get(): Required<SoundConfig> {
    return { storageKey, volume, kit, key, scale, defaultOn };
  }

  function onChange(listener: (on: boolean) => void) {
    watch();
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  const settings: Settings = { configure, get, isEnabled, setEnabled, onChange };
  return settings;
}
