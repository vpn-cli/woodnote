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
  "a[href], button, [role='button'], [role='tab'], [role='option'], [role='radio'], [role='switch'], [role='menuitem'], summary";

const SILENT = "[data-sound='custom'], [data-sound='none']";
const GROUP = "[role='tablist'], [role='radiogroup'], [role='listbox'], [role='group'], [role='toolbar']";

export function isSilenced(el: Element) {
  return el.closest(SILENT) !== null;
}

/** The other controls of its kind in the same group, itself included. */
function peers(el: Element, selector: string): Element[] {
  const group = el.closest(GROUP) ?? el.parentElement;
  return group ? Array.from(group.querySelectorAll(selector)) : [el];
}

export function cueFor(el: Element): Cue | null {
  if (isSilenced(el) || el.matches(":disabled, [aria-disabled='true']")) return null;

  const named = el.getAttribute("data-sound");
  if (named && hasSound(named)) {
    return { name: named, step: Number(el.getAttribute("data-sound-step")) || 0 };
  }

  if (el.tagName === "SUMMARY") {
    return { name: (el.parentElement as HTMLDetailsElement | null)?.open ? "collapse" : "expand" };
  }

  const expanded = el.getAttribute("aria-expanded");
  if (expanded !== null) return { name: expanded === "true" ? "collapse" : "expand" };

  const role = el.getAttribute("role");
  if (role === "switch") {
    return { name: el.getAttribute("aria-checked") === "true" ? "deselect" : "select", step: 2 };
  }

  const chosen = el.getAttribute("aria-selected") ?? el.getAttribute("aria-checked");
  if (role === "tab" || role === "radio" || role === "option" || chosen !== null) {
    if (chosen === "true") return { name: "tap" };
    const kind = role ? `[role='${role}']` : "[aria-selected], [aria-checked]";
    return { name: "select", step: Math.max(0, peers(el, kind).indexOf(el)) };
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
  const scope = input.form ?? input.ownerDocument;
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
