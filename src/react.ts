import { useEffect, useSyncExternalStore, type RefObject } from "react";
import { attachSounds, type AttachOptions } from "./attach.js";
import { isSoundEnabled, onSoundChange } from "./settings.js";
import { toggleSound } from "./sounds.js";

/**
 * Plays a fitting sound for every press on the page while the component is mounted, or only for
 * presses inside `ref` when one is given. `options` are attachSounds' (`{ hover: true }`); pass
 * `null` as `ref` to use them for the whole page.
 */
export function useSoundCues(ref?: RefObject<Element | null> | null, { hover = false }: AttachOptions = {}) {
  useEffect(() => {
    if (!ref) return attachSounds(null, { hover });
    const el = ref.current;
    return el ? attachSounds(el, { hover }) : undefined;
  }, [ref, hover]);
}

/** Whether sounds are on, and a function that turns them on or off with a sound. */
export function useSoundEnabled(): [on: boolean, toggle: () => boolean] {
  // The server can't know the visitor's choice, so it renders sounds as on, their default.
  const on = useSyncExternalStore(onSoundChange, isSoundEnabled, () => true);
  return [on, toggleSound];
}
