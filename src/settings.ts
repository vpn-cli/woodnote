// Whether sounds play, how loud they are, and where the visitor's choice is remembered.
// Sounds are on until the visitor turns them off.

export interface SoundConfig {
  /** The localStorage key that remembers the visitor's choice. `null` remembers nothing. Default `"woodnote"`. */
  storageKey?: string | null;
  /** Overall loudness, from 0 to 1. Default 1. */
  volume?: number;
}

let storageKey: string | null = "woodnote";
let volume = 1;
// Read from storage the first time it is needed, so a sound played before any setup still
// respects the visitor's choice.
let enabled: boolean | null = null;
const listeners = new Set<(on: boolean) => void>();

function stored(): boolean | null {
  if (storageKey === null) return null;
  const value = localStorage.getItem(storageKey);
  return value === null ? null : value !== "off";
}

function announce(on: boolean) {
  for (const listener of listeners) listener(on);
}

export function configureSound(config: SoundConfig) {
  if (config.volume !== undefined) volume = Math.min(1, Math.max(0, config.volume));
  if (config.storageKey !== undefined && config.storageKey !== storageKey) {
    const before = enabled === null ? null : isSoundEnabled();
    storageKey = config.storageKey;
    enabled = null;
    if (before !== null && before !== isSoundEnabled()) announce(!before);
  }
}

export function getVolume() {
  return volume;
}

export function isSoundEnabled(): boolean {
  if (enabled === null) {
    if (typeof window === "undefined") return true;
    try {
      enabled = stored() ?? true;
    } catch {
      // Storage can be blocked (a sandboxed frame, strict privacy settings): sounds stay on.
      return true;
    }
  }
  return enabled;
}

/** Turns sounds on or off and remembers the choice. Plays nothing: see `toggleSound` for that. */
export function setSoundEnabled(on: boolean) {
  const changed = isSoundEnabled() !== on;
  enabled = on;
  if (storageKey !== null) {
    try {
      localStorage.setItem(storageKey, on ? "on" : "off");
    } catch {}
  }
  if (changed) announce(on);
}

/** Calls `listener` whenever sounds are turned on or off. Returns a function that stops it. */
export function onSoundChange(listener: (on: boolean) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
