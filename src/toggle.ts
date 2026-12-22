import { isSoundEnabled, onSoundChange } from "./settings.js";
import { toggleSound } from "./sounds.js";

export interface SoundToggleOptions {
  /** Called with the new setting after each press. */
  onChange?: (on: boolean) => void;
}

/**
 * Makes `button` the page's sound switch. It becomes a switch to assistive technology, its
 * `aria-checked` follows the setting however that changes, and a press turns sound on or off with
 * `sound-on` or `sound-off`. attachSounds leaves it to this, so a press is heard once. Use a
 * `<button>`, which Enter and Space already press. Returns a function that unbinds it.
 */
export function bindSoundToggle(button: HTMLElement, { onChange }: SoundToggleOptions = {}): () => void {
  button.setAttribute("role", "switch");
  button.setAttribute("data-sound", "custom");
  if (button.tagName === "BUTTON" && !button.hasAttribute("type")) button.setAttribute("type", "button");

  const show = (on: boolean) => button.setAttribute("aria-checked", String(on));
  show(isSoundEnabled());
  const stop = onSoundChange(show);

  const press = () => {
    const on = toggleSound();
    onChange?.(on);
  };
  button.addEventListener("click", press);

  return () => {
    stop();
    button.removeEventListener("click", press);
  };
}
