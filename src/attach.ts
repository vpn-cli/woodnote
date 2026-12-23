import {
  CHOICES,
  PRESSABLE,
  choiceCue,
  chosenIn,
  cueFor,
  hostOf,
  isHeardOnChange,
  isSilenced,
  radioStep,
  slideStep,
  type Cue,
} from "./cues.js";
import { main } from "./main.js";
import { claim, hears, isAudioOn, wakeIfResting } from "./page.js";
import type { Woodnote } from "./woodnote.js";

/** The keys that move the choice in a tab list, radio group or list box. */
const MOVES = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"]);

/** Controls the browser presses on its own for Enter and Space, with a click heard as any other. */
const NATIVE = "a[href], button, input, select, textarea, summary";

/** Whether `node` is an element. Checked by shape, so an element of an iframe counts too. */
function isElement(node: unknown): node is Element {
  return typeof (node as Element | null)?.matches === "function";
}

/** Whether `node` is an `<input>`, of this window or an iframe's. */
function isInput(node: unknown): node is HTMLInputElement {
  return isElement(node) && node.tagName === "INPUT";
}

/** Where `x`, in the coordinates of the window `el` is shown in, sits across it, from 0 to 1. */
function share(el: Element, x: number) {
  const view = el.ownerDocument?.defaultView ?? window;
  return x / view.innerWidth;
}

/** Where an element sits across the screen, from 0 at the left edge to 1 at the right. */
function across(el: Element) {
  const box = el.getBoundingClientRect();
  return share(el, box.left + box.width / 2);
}

/**
 * The elements an event passed through, from where it happened outwards. This goes into shadow roots,
 * where `event.target` stops at the custom element that holds one.
 */
function pathOf(event: Event): EventTarget[] {
  const path = typeof event.composedPath === "function" ? event.composedPath() : [];
  if (path.length > 0) return path;
  const out: EventTarget[] = [];
  for (let at = event.target as Element | null; at; at = at.parentElement) out.push(at);
  return out;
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
 * they move. Controls inside shadow roots, such as a design system's custom elements, are heard too.
 * Returns a function that removes the listeners.
 *
 * Where several are attached around a press, on the document and on an element inside it, only the one
 * nearest the press plays, so each press is heard once.
 */
export function attachSounds(
  root?: Document | Element | ShadowRoot | null,
  { hover = false, woodnote = main }: AttachOptions = {}
): () => void {
  const target: EventTarget | null = root ?? (typeof document === "undefined" ? null : document);
  if (!target) return () => {};
  const { playSound, prepareSound, hasSound, isSoundEnabled } = woodnote;
  /** This attachment, as the page's list of who listens where knows it. */
  const me = {};

  /**
   * The control an event happened on: the nearest one on its way out to `root`. With `changing`, a
   * checkbox or radio button stops the search: it is heard as it changes, so its press is not, or it
   * would sound twice. That holds for one with a role too (role="switch" is common).
   */
  const controlIn = (event: Event, changing: "stop" | "pass") => {
    for (const node of pathOf(event)) {
      if (node === target) break;
      if (!isElement(node)) continue;
      if (changing === "stop" && isHeardOnChange(node)) return null;
      if (node.matches(PRESSABLE)) return node;
    }
    return null;
  };

  /** The sound for `el`. A custom element can name the sound of the control drawn inside it with data-sound. */
  const cueOf = (el: Element): Cue | null => {
    const own = cueFor(el, hasSound);
    if (!own || el.hasAttribute("data-sound")) return own;
    for (let host = hostOf(el); host; host = hostOf(host)) {
      const named = host.getAttribute("data-sound");
      if (named && hasSound(named)) return { name: named, step: Number(host.getAttribute("data-sound-step")) || 0 };
    }
    return own;
  };

  const press = (el: Element | null, x?: number) => {
    if (!el) return;
    const cue = cueOf(el);
    if (cue) playSound(cue.name, { x: x ?? across(el), step: cue.step });
  };

  /** A checkbox or radio button that has just changed. */
  const changed = (input: HTMLInputElement) => {
    if (isSilenced(input) || input.disabled) return;
    const x = across(input.closest("label") ?? input);
    if (input.type === "radio") playSound("select", { x, step: radioStep(input) });
    else if (input.type === "checkbox") playSound(input.checked ? "select" : "deselect", { x, step: 2 });
  };

  /** Rested audio starts waking as the visitor heads for a control, if this woodnote's sound is on. */
  const approach = () => wakeIfResting(isSoundEnabled);

  // A finger that lands on a link may be starting a scroll, so a touch is heard on the click it turns
  // into, and not at all if it turns into a scroll. Its sound is still chosen as the finger lands, when
  // a mouse press's is, before the control has changed.
  let touched: { el: Element; cue: Cue } | null = null;

  const handlePointer = (event: Event) => {
    const pointer = event as PointerEvent;
    touched = null;
    if (pointer.button !== 0) return;
    const el = controlIn(event, "stop");
    if (pointer.pointerType === "touch") {
      // The sound comes when the finger lifts; audio can start waking now.
      approach();
      const cue = el ? cueOf(el) : null;
      if (el && cue) touched = { el, cue };
      return;
    }
    if (el) press(el, share(el, pointer.clientX));
  };

  const handleCancel = () => {
    touched = null;
  };

  const handleClick = (event: Event) => {
    const click = event as MouseEvent;
    if (!click.isTrusted) return;
    // A checkbox or radio button inside a shadow root changes where the page can't hear it, since its
    // change event stays inside. By its click it has changed, so it is heard then.
    const first = pathOf(event).find(isElement);
    if (isInput(first) && isHeardOnChange(first) && hostOf(first)) return changed(first);
    // Enter or Space on a button or link arrives as a click with no pointer behind it.
    if (click.detail === 0) return press(controlIn(event, "stop"));
    const touch = touched;
    touched = null;
    if (touch && controlIn(event, "stop") === touch.el) {
      playSound(touch.cue.name, { x: share(touch.el, click.clientX), step: touch.cue.step });
    }
  };

  // Enter and Space on a control drawn with a role, such as a <div role="switch">, make no click the
  // page can trust, so the key is the press. Its sound is chosen before the page's own handler runs.
  const handleKey = (event: Event) => {
    const key = event as KeyboardEvent;
    if ((key.key !== "Enter" && key.key !== " ") || key.repeat || !key.isTrusted) return;
    const first = pathOf(event).find(isElement);
    // Keys typed into a field are words, not presses.
    if (!first || first.matches("input, textarea, select") || (first as HTMLElement).isContentEditable) return;
    const el = controlIn(event, "stop");
    if (el && !el.matches(NATIVE)) press(el);
  };

  // Radio buttons, checkboxes and drop-down lists are heard when they change, by click or by key.
  const handleChange = (event: Event) => {
    const input = pathOf(event).find(isElement);
    if (!input) return;
    if (input.tagName === "SELECT") {
      const list = input as HTMLSelectElement;
      if (!list.multiple && !isSilenced(list)) playSound("select", { x: across(list), step: Math.max(0, list.selectedIndex) });
      return;
    }
    if (isInput(input)) changed(input);
  };

  // In a tab list, radio group or list box, arrow keys can move the choice with no press at all. The
  // page moves it in its own time (some libraries wait a tick to move focus first), so the group is
  // watched for a moment after the key for the choice to change.
  const handleArrow = (event: Event) => {
    if (!MOVES.has((event as KeyboardEvent).key) || typeof MutationObserver === "undefined") return;
    const group = pathOf(event).find(isElement)?.closest(CHOICES);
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
  const sliderIn = (event: Event) => {
    const el = pathOf(event).find(isElement);
    return isInput(el) && el.type === "range" && !isSilenced(el) && !el.disabled ? el : null;
  };
  const noteSlider = (event: Event) => {
    const slider = sliderIn(event);
    if (slider) sliderAt.set(slider, slideStep(slider));
  };
  const handleInput = (event: Event) => {
    const input = sliderIn(event);
    if (!input) return;
    const step = slideStep(input);
    if (sliderAt.get(input) === step) return;
    sliderAt.set(input, step);
    const box = input.getBoundingClientRect();
    playSound("slide", { x: share(input, box.left + (box.width * step) / 10), step });
  };

  // Hover is heard once per control entered, from a mouse only, and only while audio is running.
  let hovered: Element | null = null;
  const handleOver = (event: Event) => {
    const pointer = event as PointerEvent;
    if (pointer.pointerType !== "mouse") return;
    const el = controlIn(event, "pass");
    if (el === hovered) return;
    hovered = el;
    if (el && isAudioOn() && cueOf(el)) playSound("hover", { x: share(el, pointer.clientX) });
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
    ["keydown", handleKey],
    ["input", handleInput],
    ["pointerup", wake],
    ["keydown", wake],
  ];
  // Only the attachment nearest the press hears it.
  const heard = listeners.map(([type, listener]): [string, (event: Event) => void] => [
    type,
    (event) => {
      if (hears(event, me)) listener(event);
    },
  ]);
  // Over an attachSounds nested inside this one, the mouse has left whatever this one last heard it
  // enter, so coming back to that control is a hover again.
  if (hover) heard.push(["pointerover", (event) => (hears(event, me) ? handleOver(event) : (hovered = null))]);
  // Audio woodnote rested after a quiet while starts again as the visitor heads for something to press:
  // the mouse moving, focus moving, or a finger landing (in handlePointer). By the press, it is running.
  const approaching: [string, (event: Event) => void][] = ["pointermove", "focusin"].map((type) => [type, approach]);
  const all = [...heard, ...approaching];
  const release = claim(target, me);
  const options = { capture: true, passive: true };
  for (const [type, listener] of all) target.addEventListener(type, listener, options);
  return () => {
    release();
    for (const [type, listener] of all) target.removeEventListener(type, listener, options);
  };
}
