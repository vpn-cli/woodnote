import { CHOICES, PRESSABLE, choiceCue, chosenIn, cueFor, isHeardOnChange, isSilenced, radioStep, slideStep, type Cue } from "./cues.js";
import { main } from "./main.js";
import { claim, hears, isSoundUnlocked, wakeIfResting } from "./page.js";
import type { Woodnote } from "./woodnote.js";

/** The keys that move the choice in a tab list, radio group or list box. */
const MOVES = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"]);

/** Where an element sits across the screen, from 0 at the left edge to 1 at the right. */
function across(el: Element) {
  const box = el.getBoundingClientRect();
  return (box.left + box.width / 2) / window.innerWidth;
}

export interface AttachOptions {
  /**
   * A faint `hover` as the mouse moves onto something pressable. Off by default: on a page with many
   * controls it is a lot of sound. It is heard only once the page is already making sound, since a
   * browser won't start audio for a hover.
   */
  hover?: boolean;
  /** The woodnote that plays the sounds, from createWoodnote. Default: the page's own. */
  woodnote?: Woodnote;
}

/**
 * Gives every press under `root` (the whole document by default) a sound that fits it, heard on the
 * press, from the side of the screen it happened on. A touch is heard when it turns out to be a tap,
 * so scrolling makes no sound. Radio buttons and checkboxes are heard when they change, and sliders as
 * they move. Returns a function that removes the listeners.
 *
 * Where several are attached around a press, on the document and on an element inside it, only the one
 * nearest the press plays, so each press is heard once.
 */
export function attachSounds(root?: Document | Element | null, { hover = false, woodnote = main }: AttachOptions = {}): () => void {
  const target: EventTarget | null = root ?? (typeof document === "undefined" ? null : document);
  if (!target) return () => {};
  const { playSound, prepareSound, hasSound } = woodnote;
  const cueOf = (el: Element) => cueFor(el, hasSound);
  /** This attachment, as the page's list of who listens where knows it. */
  const me = {};

  // An <input> checkbox given a role (role="switch" is common) is still a checkbox: its change is heard,
  // so its press is not, or it would sound twice.
  const pressableAt = (target: EventTarget | null) => {
    const el = (target as Element | null)?.closest?.(PRESSABLE) ?? null;
    return el && !isHeardOnChange(el) ? el : null;
  };

  const press = (pressed: EventTarget | null, x?: number) => {
    const el = pressableAt(pressed);
    if (!el) return;
    const cue = cueOf(el);
    if (cue) playSound(cue.name, { x: x ?? across(el), step: cue.step });
  };

  // A finger that lands on a link may be starting a scroll, so a touch is heard on the click it turns
  // into, and not at all if it turns into a scroll. Its sound is still chosen as the finger lands, when
  // a mouse press's is, before the control has changed.
  let touched: { el: Element; cue: Cue } | null = null;

  const handlePointer = (event: Event) => {
    const pointer = event as PointerEvent;
    touched = null;
    if (pointer.button !== 0) return;
    if (pointer.pointerType === "touch") {
      // The sound comes when the finger lifts; audio can start waking now.
      wakeIfResting();
      const el = pressableAt(pointer.target);
      const cue = el ? cueOf(el) : null;
      if (el && cue) touched = { el, cue };
      return;
    }
    press(pointer.target, pointer.clientX / window.innerWidth);
  };

  const handleCancel = () => {
    touched = null;
  };

  const handleClick = (event: Event) => {
    const click = event as MouseEvent;
    if (!click.isTrusted) return;
    // Enter or Space on a button or link arrives as a click with no pointer behind it.
    if (click.detail === 0) return press(click.target);
    const touch = touched;
    touched = null;
    if (touch && pressableAt(click.target) === touch.el) {
      playSound(touch.cue.name, { x: click.clientX / window.innerWidth, step: touch.cue.step });
    }
  };

  // Radio buttons, checkboxes and drop-down lists are heard when they change, by click or by key.
  const handleChange = (event: Event) => {
    const input = event.target as Element | null;
    if (!input?.closest || isSilenced(input)) return;
    if (input.tagName === "SELECT") {
      const list = input as HTMLSelectElement;
      if (!list.multiple) playSound("select", { x: across(list), step: Math.max(0, list.selectedIndex) });
      return;
    }
    if (!(input instanceof HTMLInputElement)) return;
    const x = across(input.closest("label") ?? input);
    if (input.type === "radio") playSound("select", { x, step: radioStep(input) });
    else if (input.type === "checkbox") playSound(input.checked ? "select" : "deselect", { x, step: 2 });
  };

  // In a tab list, radio group or list box, arrow keys can move the choice with no press at all. The
  // page moves it in its own time (some libraries wait a tick to move focus first), so the group is
  // watched for a moment after the key for the choice to change.
  const handleArrow = (event: Event) => {
    if (!MOVES.has((event as KeyboardEvent).key) || typeof MutationObserver === "undefined") return;
    const group = (event.target as Element | null)?.closest?.(CHOICES);
    if (!group) return;
    const before = chosenIn(group);
    const watch = new MutationObserver(() => {
      const now = chosenIn(group);
      if (!now || now === before) return;
      stop();
      const cue = choiceCue(now, hasSound);
      if (cue) playSound(cue.name, { x: across(now), step: cue.step });
    });
    const stop = () => {
      watch.disconnect();
      clearTimeout(timer);
    };
    const timer = setTimeout(stop, 250);
    watch.observe(group, { subtree: true, attributes: true, attributeFilter: ["aria-selected", "aria-checked"] });
  };

  // A slider is heard as its value moves, once for each tenth of its range it reaches, and not for
  // the step it starts on, which is noted when it is pressed or focused.
  const sliderAt = new WeakMap<HTMLInputElement, number>();
  const isSlider = (el: EventTarget | null): el is HTMLInputElement =>
    el instanceof HTMLInputElement && el.type === "range" && !isSilenced(el) && !el.disabled;
  const noteSlider = (event: Event) => {
    if (isSlider(event.target)) sliderAt.set(event.target, slideStep(event.target));
  };
  const handleInput = (event: Event) => {
    const input = event.target;
    if (!isSlider(input)) return;
    const step = slideStep(input);
    if (sliderAt.get(input) === step) return;
    sliderAt.set(input, step);
    const box = input.getBoundingClientRect();
    playSound("slide", { x: (box.left + (box.width * step) / 10) / window.innerWidth, step });
  };

  // Hover is heard once per control entered, from a mouse only, and only while audio is running.
  let hovered: Element | null = null;
  const handleOver = (event: Event) => {
    const pointer = event as PointerEvent;
    if (pointer.pointerType !== "mouse") return;
    const el = (pointer.target as Element | null)?.closest?.(PRESSABLE) ?? null;
    if (el === hovered) return;
    hovered = el;
    if (el && isSoundUnlocked() && cueOf(el)) playSound("hover", { x: pointer.clientX / window.innerWidth });
  };

  // A phone lets audio start only once a touch ends, so every gesture also wakes it.
  const wake = () => prepareSound();

  const listeners: [string, (event: Event) => void][] = [
    ["pointerdown", handlePointer],
    ["pointerdown", noteSlider],
    ["pointercancel", handleCancel],
    ["focusin", noteSlider],
    ["click", handleClick],
    ["change", handleChange],
    ["keydown", handleArrow],
    ["input", handleInput],
    ["pointerup", wake],
    ["keydown", wake],
  ];
  if (hover) listeners.push(["pointerover", handleOver]);

  // Only the attachment nearest the press hears it.
  const heard = listeners.map(([type, listener]): [string, (event: Event) => void] => [
    type,
    (event) => {
      if (hears(event, me)) listener(event);
    },
  ]);
  // Audio woodnote rested after a quiet while starts again as the visitor heads for something to press:
  // the mouse moving, focus moving, or a finger landing (in handlePointer). By the press, it is running.
  const approach: [string, (event: Event) => void][] = ["pointermove", "focusin"].map((type) => [
    type,
    wakeIfResting,
  ]);
  const all = [...heard, ...approach];
  const release = claim(target, me);
  const options = { capture: true, passive: true };
  for (const [type, listener] of all) target.addEventListener(type, listener, options);
  return () => {
    release();
    for (const [type, listener] of all) target.removeEventListener(type, listener, options);
  };
}
