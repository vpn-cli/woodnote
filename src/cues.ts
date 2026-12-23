import { hasSound, type PlayableSound } from "./sounds.js";

// Which sound a press makes, read from what the control already tells assistive technology:
// a tab, a switch, something that opens. A control can name its own sound with data-sound, or
// take care of its sound itself with data-sound="custom" (which also covers everything inside it).

export interface Cue {
  name: PlayableSound;
  step?: number;
}

/** Everything a visitor can press. Form fields are heard through their change events instead. */
export const PRESSABLE =
  "a[href], button, input[type='button'], input[type='submit'], input[type='reset'], [role='button'], [role='tab'], [role='option'], [role='radio'], [role='switch'], [role='checkbox'], [role='menuitem'], [role='menuitemcheckbox'], [role='menuitemradio'], summary";

/** A checkbox or radio button that is an `<input>`, heard through its change event rather than its press. */
export function isHeardOnChange(el: Element) {
  const type = el.tagName === "INPUT" ? (el as HTMLInputElement).type : "";
  return type === "checkbox" || type === "radio";
}

const SILENT = "[data-sound='custom'], [data-sound='none']";
const GROUP = "[role='tablist'], [role='radiogroup'], [role='listbox'], [role='group'], [role='toolbar']";

/** Groups whose choice arrow keys move without a press. */
export const CHOICES = "[role='tablist'], [role='radiogroup'], [role='listbox']";

/** The option chosen in a group of them, if one is. */
export function chosenIn(group: Element): Element | null {
  return group.querySelector("[aria-selected='true'], [aria-checked='true']");
}

/** The element a shadow root belongs to, if `el` is inside one. */
export function hostOf(el: Element): Element | null {
  const root = typeof el.getRootNode === "function" ? el.getRootNode() : null;
  return (root as ShadowRoot | null)?.host ?? null;
}

/** Whether `el` is silenced, by itself or anything around it, out through any shadow roots it is in. */
export function isSilenced(el: Element) {
  for (let at: Element | null = el; at; at = hostOf(at)) {
    if (at.closest(SILENT)) return true;
  }
  return false;
}

/** The other controls of its kind in the same group, itself included. */
function peers(el: Element, selector: string): Element[] {
  const group = el.closest(GROUP) ?? el.parentElement;
  return group ? Array.from(group.querySelectorAll(selector)) : [el];
}

/** Whether `el` makes no sound: silenced, or disabled. */
function isQuiet(el: Element) {
  return isSilenced(el) || el.matches(":disabled, [aria-disabled='true']");
}

/** Whether a name can be played: by default, in every woodnote. */
type Has = (name: string) => name is PlayableSound;

/** The sound `el` names with data-sound, if it names one that `has` knows. */
function namedCue(el: Element, has: Has): Cue | null {
  const named = el.getAttribute("data-sound");
  return named && has(named) ? { name: named, step: Number(el.getAttribute("data-sound-step")) || 0 } : null;
}

/** A tab, radio or option being chosen: `select`, on the note of its place among the others. */
function choosing(el: Element): Cue {
  const role = el.getAttribute("role");
  const kind = role ? `[role='${role}']` : "[aria-selected], [aria-checked]";
  return { name: "select", step: Math.max(0, peers(el, kind).indexOf(el)) };
}

/** The sound for a tab, radio or option that has just been chosen without a press, by arrow key. */
export function choiceCue(el: Element, has: Has = hasSound): Cue | null {
  if (isQuiet(el)) return null;
  return namedCue(el, has) ?? choosing(el);
}

/**
 * The sound a press on `el` makes, or null for none. `has` says which names `data-sound` may use: by
 * default, the sounds every woodnote has.
 */
export function cueFor(el: Element, has: Has = hasSound): Cue | null {
  if (isQuiet(el)) return null;

  const named = namedCue(el, has);
  if (named) return named;

  if (el.tagName === "SUMMARY") {
    return { name: (el.parentElement as HTMLDetailsElement | null)?.open ? "collapse" : "expand" };
  }

  const expanded = el.getAttribute("aria-expanded");
  if (expanded !== null) return { name: expanded === "true" ? "collapse" : "expand" };

  const role = el.getAttribute("role");
  // On or off, whatever it is drawn as: a switch, a checkbox built from a button, a menu's checkbox item.
  if (role === "switch" || role === "checkbox" || role === "menuitemcheckbox") {
    return { name: el.getAttribute("aria-checked") === "true" ? "deselect" : "select", step: 2 };
  }

  const chosen = el.getAttribute("aria-selected") ?? el.getAttribute("aria-checked");
  if (role === "tab" || role === "radio" || role === "option" || role === "menuitemradio" || chosen !== null) {
    return chosen === "true" ? { name: "tap" } : choosing(el);
  }

  const pressed = el.getAttribute("aria-pressed");
  if (pressed !== null) {
    const group = peers(el, "[aria-pressed]");
    // Several pressed-or-not buttons side by side act as one choice; a lone one is a switch.
    if (group.length > 1) {
      return pressed === "true" ? { name: "tap" } : { name: "select", step: group.indexOf(el) };
    }
    return { name: pressed === "true" ? "deselect" : "select", step: 2 };
  }

  return { name: "tap" };
}

/** A radio button's place among the others with its name, for its note. */
export function radioStep(input: HTMLInputElement) {
  if (!input.name) return 0;
  // Its form, else the document or shadow root it is in.
  const scope = input.form ?? (input.getRootNode() as Document | ShadowRoot);
  const radios = Array.from(scope.querySelectorAll<HTMLInputElement>("input[type='radio']")).filter(
    (radio) => radio.name === input.name
  );
  return Math.max(0, radios.indexOf(input));
}

/** Where a slider's value sits in its range, from 0 at its lowest to 10 at its highest, for its note. */
export function slideStep(input: HTMLInputElement) {
  const min = input.min === "" ? 0 : Number(input.min);
  const max = input.max === "" ? 100 : Number(input.max);
  const value = Number(input.value);
  if (!(max > min) || !Number.isFinite(value)) return 0;
  return Math.min(10, Math.max(0, Math.round(((value - min) / (max - min)) * 10)));
}
