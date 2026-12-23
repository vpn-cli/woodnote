// What every woodnote on a page shares, even woodnotes from two copies of the package in one bundle:
// one audio context, its rest when nothing plays, and the elements whose presses are listened to.

interface Page {
  context: AudioContext | null;
  /** Suspended by woodnote for want of anything to play, not held by the browser. */
  resting: boolean;
  /** Asked to start, and not yet running. */
  waking: boolean;
  timer: ReturnType<typeof setTimeout> | undefined;
  /** How long audio runs with nothing to play before it is suspended. */
  restMs: number;
  /** Each element listened to, with whoever listens there, the latest last. */
  roots: WeakMap<EventTarget, object[]>;
  /** Sounds made with defineSound, which every copy of woodnote on the page can play. */
  defined: Map<string, unknown>;
}

const KEY = Symbol.for("woodnote.page");

/** The page's shared state, made by whichever copy of woodnote gets there first. */
export function page(): Page {
  const global = globalThis as { [KEY]?: Partial<Page> };
  const shared = (global[KEY] ??= {});
  // Filled in field by field, so a copy of woodnote newer than the one that made it finds what it needs.
  shared.context ??= null;
  shared.resting ??= false;
  shared.waking ??= false;
  shared.restMs ??= 30_000;
  shared.roots ??= new WeakMap();
  shared.defined ??= new Map();
  return shared as Page;
}

/** Suspends audio once `restMs` pass with nothing played; each sound starts the wait again. */
export function restLater() {
  const shared = page();
  clearTimeout(shared.timer);
  shared.timer = setTimeout(() => {
    const ctx = shared.context;
    if (ctx?.state !== "running") return;
    shared.resting = true;
    void ctx.suspend().catch(() => {});
  }, shared.restMs);
}

/** How long audio runs with nothing to play before it is suspended. For tests. */
export function setRestDelay(ms: number) {
  page().restMs = ms;
}

/** The page's audio context, made on first use. Null where there is no Web Audio. */
export function audioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const shared = page();
  if (shared.context && shared.context.state !== "closed") return shared.context;
  const Ctor =
    window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  let ctx: AudioContext;
  try {
    ctx = new Ctor({ latencyHint: "interactive" });
  } catch {
    return null;
  }
  shared.context = ctx;
  // A running audio context keeps the sound card awake, playing silence, for as long as the page is
  // open. After a while with nothing to play it is suspended, and the next sound wakes it.
  ctx.addEventListener("statechange", () => {
    if (ctx.state !== "running") return;
    shared.resting = false;
    shared.waking = false;
    restLater();
  });
  return ctx;
}

/**
 * Whether the browser would let audio start now: once the visitor has pressed something on the page.
 * Asking before that does nothing but print a warning in the console. A browser that can't say is
 * asked anyway.
 */
function mayStart() {
  const activation = typeof navigator === "undefined" ? undefined : navigator.userActivation;
  return activation ? activation.hasBeenActive : true;
}

/**
 * Whether a sound can be scheduled now: audio is running, and woodnote isn't putting it to rest. While
 * a rest is under way the state still says running, and a sound scheduled then would freeze with it
 * and play late, at the next wake.
 */
export function isLive(ctx: AudioContext) {
  return ctx.state === "running" && !page().resting;
}

/** Asks the browser to start audio, once it would. */
export function wake() {
  const shared = page();
  const ctx = shared.context;
  if (!ctx || isLive(ctx) || ctx.state === "closed" || shared.waking) return;
  if (!shared.resting && !mayStart()) return;
  shared.waking = true;
  ctx.resume().then(
    () => (shared.waking = false),
    () => (shared.waking = false)
  );
}

/**
 * Wakes audio that woodnote rested, ahead of a press: a browser takes from 30 ms (Chrome) to 150 ms
 * (Firefox) to start it again, which a sound waiting on the press would be heard late by.
 */
export function wakeIfResting(allowed: () => boolean = () => true) {
  if (page().resting && allowed()) wake();
}

/** Whether woodnote's audio is running, or resting: woodnote's own pause, which the browser would still let play. */
export function isAudioOn() {
  const shared = page();
  return shared.context?.state === "running" || shared.resting;
}

/**
 * Whether the browser lets the page make sound: false until the visitor's first press on the page,
 * true after it.
 */
export function isSoundUnlocked() {
  if (isAudioOn()) return true;
  // Audio that hasn't been asked for yet, with sound off, say, would start now if it were.
  const activation = typeof navigator === "undefined" ? undefined : navigator.userActivation;
  return activation ? activation.hasBeenActive : false;
}

/** Marks `root` as listened to by `owner`, the latest there, until the returned function is called. */
export function claim(root: EventTarget, owner: object): () => void {
  const { roots } = page();
  let owners = roots.get(root);
  if (!owners) roots.set(root, (owners = []));
  owners.push(owner);
  return () => {
    const at = owners.indexOf(owner);
    if (at >= 0) owners.splice(at, 1);
  };
}

/**
 * Whether `owner` is the one to hear `event`: the listener on the element nearest to where it happened,
 * and the latest there. A press is heard once, however many woodnotes listen around it.
 */
export function hears(event: Event, owner: object): boolean {
  const { roots } = page();
  const path = typeof event.composedPath === "function" ? event.composedPath() : [];
  for (const node of path) {
    const owners = roots.get(node);
    if (owners && owners.length > 0) return owners[owners.length - 1] === owner;
  }
  return true;
}
