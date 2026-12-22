"use client";
// Hooks and a component that holds state, so React Server Components treat this file as client code:
// <SoundToggle /> can go straight into a server component, such as a Next.js layout.

import {
  createContext,
  createElement,
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useSyncExternalStore,
  type ButtonHTMLAttributes,
  type ReactNode,
  type RefCallback,
  type RefObject,
  type SVGProps,
} from "react";
import { attachSounds, type AttachOptions } from "./attach.js";
import { main } from "./main.js";
import type { PlayableSound } from "./sounds.js";
import type { Woodnote } from "./woodnote.js";

const WoodnoteContext = createContext<Woodnote>(main);

/**
 * Gives the components inside it a woodnote of your own, from createWoodnote: useSoundCues,
 * useSoundCuesRef, useSoundEnabled and SoundToggle use it in place of the page's own.
 */
export function WoodnoteProvider({ value, children }: { value: Woodnote; children?: ReactNode }) {
  return createElement(WoodnoteContext.Provider, { value }, children);
}

/** The woodnote in use here: the nearest WoodnoteProvider's, or the page's own. */
export function useWoodnote(): Woodnote {
  return useContext(WoodnoteContext);
}

declare module "react" {
  // The names must match React's own declaration to merge with it.
  interface HTMLAttributes<T> {
    /**
     * The sound woodnote plays when this is pressed: a sound's name, `"none"` for silence here and
     * inside, or `"custom"` for a control that plays its own. Names from `CustomSounds` are accepted.
     */
    "data-sound"?: PlayableSound | "none" | "custom" | undefined;
  }
}

/**
 * Plays a fitting sound for every press on the page while the component is mounted, or only for
 * presses inside `ref` when one is given, from whenever the element is there. `options` are
 * attachSounds' (`{ hover: true }`); pass `null` as `ref` to use them for the whole page.
 */
export function useSoundCues(ref?: RefObject<Element | null> | null, { hover = false }: Omit<AttachOptions, "woodnote"> = {}) {
  const woodnote = useWoodnote();
  const attached = useRef<{ root: Element | null; hover: boolean; woodnote: Woodnote; stop: () => void } | null>(null);
  // After every render, since the element a ref points at can appear, change or go in any of them.
  useEffect(() => {
    const root = ref ? ref.current : null;
    const now = attached.current;
    if (now && now.root === root && now.hover === hover && now.woodnote === woodnote) return;
    now?.stop();
    // A ref with no element yet: nothing to listen to until it has one.
    attached.current = ref && !root ? null : { root, hover, woodnote, stop: attachSounds(root, { hover, woodnote }) };
  });
  useEffect(
    () => () => {
      attached.current?.stop();
      attached.current = null;
    },
    []
  );
}

/**
 * A ref that plays a fitting sound for every press inside the element it is given to:
 * `<section ref={useSoundCuesRef()}>`. It listens from when the element appears to when it goes, however
 * it comes and goes. `options` are attachSounds' (`{ hover: true }`).
 */
export function useSoundCuesRef<T extends Element = Element>({ hover = false }: Omit<AttachOptions, "woodnote"> = {}): RefCallback<T> {
  const woodnote = useWoodnote();
  const stop = useRef<(() => void) | null>(null);
  return useCallback(
    (el: T | null) => {
      stop.current?.();
      stop.current = el ? attachSounds(el, { hover, woodnote }) : null;
    },
    [hover, woodnote]
  );
}

/** Whether sounds are on, and a function that turns them on or off with a sound. */
export function useSoundEnabled(): [on: boolean, toggle: () => boolean] {
  const { onSoundChange, isSoundEnabled, getSoundConfig, toggleSound } = useWoodnote();
  // The server can't know the visitor's choice, so it renders the default, and hydration starts from it.
  const on = useSyncExternalStore(onSoundChange, isSoundEnabled, () => getSoundConfig().defaultOn);
  return [on, toggleSound];
}

/** A speaker, with sound waves when `on` and a cross when not. It takes the text colour and size. */
export function SoundIcon({ on, style, ...rest }: { on: boolean } & SVGProps<SVGSVGElement>) {
  return createElement(
    "svg",
    {
      viewBox: "0 0 16 16",
      width: "1em",
      height: "1em",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: 1.4,
      strokeLinecap: "round",
      strokeLinejoin: "round",
      "aria-hidden": true,
      focusable: "false",
      style: { verticalAlign: "-0.125em", ...style },
      ...rest,
    },
    createElement("path", { d: "M2.5 6h2l3.5-3v10l-3.5-3h-2z", fill: "currentColor" }),
    on
      ? [
          createElement("path", { key: "near", d: "M10.5 5.75a3 3 0 0 1 0 4.5" }),
          createElement("path", { key: "far", d: "M12.5 3.75a6 6 0 0 1 0 8.5" }),
        ]
      : createElement("path", { d: "M10.75 6.25l3.5 3.5m0-3.5l-3.5 3.5" })
  );
}

export interface SoundToggleProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "onChange" | "role" | "type" | "aria-checked"> {
  /** What the switch is called, shown beside the icon. Default `"Sound"`. */
  label?: string;
  /** Show only the icon; `label` becomes the switch's `aria-label`. */
  iconOnly?: boolean;
  /** Content in place of the icon and label: a node, or a function of whether sound is on. */
  children?: ReactNode | ((on: boolean) => ReactNode);
  /** Called with the new setting after each press. */
  onChange?: (on: boolean) => void;
}

/**
 * A ready-made sound switch: a `<button role="switch">` whose `aria-checked` follows the setting, and
 * whose press turns sound on or off with `sound-on` or `sound-off`. It has no styles of its own; pass a
 * `className` and style `[aria-checked="true"]`. `useSoundCues` leaves it alone, so a press is heard
 * once. Calling `event.preventDefault()` in your `onClick` keeps the setting as it is.
 */
export const SoundToggle = forwardRef<HTMLButtonElement, SoundToggleProps>(function SoundToggle(
  { label = "Sound", iconOnly = false, children, onChange, onClick, ...rest },
  ref
) {
  const [on, toggle] = useSoundEnabled();
  const content =
    typeof children === "function"
      ? children(on)
      : (children ?? [
          createElement(SoundIcon, { key: "icon", on }),
          iconOnly ? null : createElement("span", { key: "label" }, " ", label),
        ]);
  return createElement(
    "button",
    {
      ...rest,
      ref,
      type: "button",
      role: "switch",
      "aria-checked": on,
      "aria-label": iconOnly ? label : rest["aria-label"],
      "data-sound": "custom",
      onClick: (event: Parameters<NonNullable<typeof onClick>>[0]) => {
        onClick?.(event);
        if (event.defaultPrevented) return;
        // Toggled first: an optional call would skip toggle() along with onChange when there is none.
        const next = toggle();
        onChange?.(next);
      },
    },
    content
  );
});
