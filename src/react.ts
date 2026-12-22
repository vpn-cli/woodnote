import { useEffect, useSyncExternalStore, type RefObject } from "react";
import { attachSounds } from "./attach.js";
import { isSoundEnabled, onSoundChange } from "./settings.js";
import { toggleSound } from "./sounds.js";

/**
 * Plays a fitting sound for every press on the page while the component is mounted, or only for
 * presses inside `ref` when one is given.
 */
export function useSoundCues(ref?: RefObject<Element | null>) {
  useEffect(() => {
    if (!ref) return attachSounds();
    const el = ref.current;
    return el ? attachSounds(el) : undefined;
  }, [ref]);
}

/** Whether sounds are on, and a function that turns them on or off with a sound. */
export function useSoundEnabled(): [on: boolean, toggle: () => boolean] {
  // The server can't know the visitor's choice, so it renders sounds as on, their default.
  const on = useSyncExternalStore(onSoundChange, isSoundEnabled, () => true);
  return [on, toggleSound];
}
