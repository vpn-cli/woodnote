import { PRESSABLE, cueFor, isSilenced, radioStep } from "./cues.js";
import { playSound, primeSound } from "./sounds.js";

/** Where an element sits across the screen, from 0 at the left edge to 1 at the right. */
function across(el: Element) {
  const box = el.getBoundingClientRect();
  return (box.left + box.width / 2) / window.innerWidth;
}

/**
 * Gives every press under `root` (the whole document by default) a sound that fits it, heard on the
 * press, from the side of the screen it happened on. Radio buttons and checkboxes are heard when they
 * change. Returns a function that removes the listeners.
 */
export function attachSounds(root?: Document | Element): () => void {
  const target: EventTarget | null = root ?? (typeof document === "undefined" ? null : document);
  if (!target) return () => {};

  const press = (pressed: EventTarget | null, x?: number) => {
    const el = (pressed as Element | null)?.closest?.(PRESSABLE);
    if (!el) return;
    const cue = cueFor(el);
    if (cue) playSound(cue.name, { x: x ?? across(el), step: cue.step });
  };

  const handlePointer = (event: Event) => {
    const pointer = event as PointerEvent;
    if (pointer.button !== 0) return;
    press(pointer.target, pointer.clientX / window.innerWidth);
  };

  // Enter or Space on a button or link arrives as a click with no pointer behind it.
  const handleClick = (event: Event) => {
    const click = event as MouseEvent;
    if (click.isTrusted && click.detail === 0) press(click.target);
  };

  // Radio buttons and checkboxes are heard when they change, by click or by arrow key.
  const handleChange = (event: Event) => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || isSilenced(input)) return;
    const x = across(input.closest("label") ?? input);
    if (input.type === "radio") playSound("select", { x, step: radioStep(input) });
    else if (input.type === "checkbox") playSound(input.checked ? "select" : "deselect", { x, step: 2 });
  };

  // A phone lets audio start only once a touch ends, so every gesture also wakes it.
  const wake = () => primeSound();

  const options = { capture: true, passive: true };
  target.addEventListener("pointerdown", handlePointer, options);
  target.addEventListener("click", handleClick, options);
  target.addEventListener("change", handleChange, options);
  target.addEventListener("pointerup", wake, options);
  target.addEventListener("keydown", wake, options);

  return () => {
    target.removeEventListener("pointerdown", handlePointer, options);
    target.removeEventListener("click", handleClick, options);
    target.removeEventListener("change", handleChange, options);
    target.removeEventListener("pointerup", wake, options);
    target.removeEventListener("keydown", wake, options);
  };
}
