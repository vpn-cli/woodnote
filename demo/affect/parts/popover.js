// Popover, from affectUI (MIT, © 2026 Florian Höller), ported to plain HTML.
// A small floating card attached to its trigger. It opens on the side you ask for and flips when there is no room, and
// lives in the top layer, so no card's overflow cuts it. A press outside, Escape or tabbing away closes it, and the
// focus goes back to the trigger. It attaches to its parent element: wrap the trigger and the card in one element.

export function initPopover(root, play) {
  for (const panel of root.querySelectorAll(".ui-pop")) {
    if (panel.hasAttribute("data-bound") || !panel.parentElement) continue;
    panel.setAttribute("data-bound", "");
    bind(panel, play);
  }
}

function bind(panel, play) {
  const anchor = panel.parentElement;
  const trigger = triggerOf(anchor, panel);
  const side = panel.dataset.side || "bottom";
  const align = panel.dataset.align || "start";
  const offset = Number(panel.dataset.offset ?? 6);
  const focusOnOpen = panel.dataset.focusOnOpen !== "false";
  const inside = (n) => !!n && (panel.contains(n) || anchor.contains(n));
  let open = false;
  let unmount = null;

  /** Every way it closes but a press on the trigger plays collapse here: those presses make no sound of their own */
  const close = (sound) => {
    if (!open) return;
    if (sound) play("collapse");
    setOpen(false);
  };

  const mount = () => {
    panel.dataset.side = side;
    panel.dataset.align = align;
    panel.hidden = false;
    showLayer(panel);
    // Next to the anchor, before paint; it follows on scroll and resize
    const update = () => place(panel, anchor.getBoundingClientRect(), side, align, offset);
    update();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    ro?.observe(panel);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);

    // The focus moves in; however it closes, if the focus was inside, the trigger gets it back
    if (focusOnOpen && !panel.contains(document.activeElement)) (firstControl(panel) ?? panel).focus({ preventScroll: true });
    let within = panel.contains(document.activeElement);
    const into = () => (within = true);
    const away = (e) => (within = !!e.relatedTarget && panel.contains(e.relatedTarget));
    panel.addEventListener("focusin", into);
    panel.addEventListener("focusout", away);

    const down = (e) => {
      if (!inside(e.target)) close(!heardElsewhere(e));
    };
    // Caught first (window, capture), so a page's own Escape – e.g. closing a detail view – doesn't fire as well
    const key = (e) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      // A menu or another popover opened from inside this one closes first
      const layer = e.target?.closest?.("[popover]");
      if (layer && layer !== panel && panel.contains(layer)) return;
      e.preventDefault();
      e.stopPropagation();
      const back = inside(document.activeElement);
      close(true);
      if (back) trigger?.focus({ preventScroll: true });
    };
    // Tabbing out of the trigger and the popover closes it
    const out = (e) => {
      const to = e.relatedTarget;
      if (inside(e.target) && to && !inside(to)) close(true);
    };
    document.addEventListener("pointerdown", down, true);
    window.addEventListener("keydown", key, true);
    document.addEventListener("focusout", out);

    unmount = () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
      ro?.disconnect();
      document.removeEventListener("pointerdown", down, true);
      window.removeEventListener("keydown", key, true);
      document.removeEventListener("focusout", out);
      panel.removeEventListener("focusin", into);
      panel.removeEventListener("focusout", away);
      // The card is gone: a hidden field would keep the focus until the next frame, so it lets go now
      if (panel.contains(document.activeElement)) document.activeElement.blur();
      hideLayer(panel);
      panel.hidden = true;
      panel.style.top = panel.style.left = panel.style.maxHeight = "";
      if (within) refocus(trigger);
    };
  };

  const setOpen = (next) => {
    if (next === open) return;
    open = next;
    trigger?.setAttribute("aria-expanded", String(next));
    if (next) mount();
    else {
      unmount?.();
      unmount = null;
    }
  };

  // The trigger toggles it, as in the docs' usage; woodnote hears its aria-expanded on the press
  trigger?.addEventListener("click", () => setOpen(!open));

  // The usage's form: sent, it closes (the submit button's own data-sound is heard); it can't be sent until it is valid
  for (const form of panel.querySelectorAll("form")) {
    const submit = form.querySelector('[type="submit"]');
    const sync = () => submit?.setAttribute("aria-disabled", String(!form.checkValidity()));
    form.addEventListener("input", sync);
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      if (!form.checkValidity()) return;
      setOpen(false);
      form.reset();
      sync();
    });
    sync();
  }
}

/* ---------- Helpers ---------- */

/** The first control inside that is shown and reachable by Tab */
const firstControl = (root) =>
  [...root.querySelectorAll("input, textarea, select, button, [href], [tabindex]")].find(
    (el) => el.tabIndex >= 0 && !el.disabled && el.getClientRects().length > 0,
  );

/** The trigger: the anchor itself when it is a control, or its first control that isn't inside the popover */
function triggerOf(anchor, panel) {
  if (anchor.matches("button, [href], input, [tabindex]")) return anchor;
  for (const el of anchor.querySelectorAll("button, [href], input, [tabindex]")) if (!panel.contains(el)) return el;
  return null;
}

/** Back to the trigger – unless something inside moved the focus somewhere on purpose */
const refocus = (trigger) =>
  window.setTimeout(() => {
    const at = document.activeElement;
    if (trigger?.isConnected && (!at || at === document.body)) trigger.focus({ preventScroll: true });
  });

/** The top layer, so no overflow cuts it and no z-index fights it */
function showLayer(el) {
  if ("showPopover" in el && !el.matches(":popover-open")) el.showPopover();
}
function hideLayer(el) {
  if ("hidePopover" in el && el.isConnected && el.matches(":popover-open")) el.hidePopover();
}

/**
 * Puts the fixed card next to a rectangle: on the preferred side, or the other one when that has more room; the edge
 * it lines up with switches when it would stick out, and it is pushed inside the window as a last resort. Too tall
 * for the room it gets: it scrolls.
 */
function place(el, r, side, align, gap) {
  const pad = 8;
  const vw = document.documentElement.clientWidth || window.innerWidth;
  const vh = window.innerHeight;
  el.style.maxHeight = "";
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  const room = { bottom: vh - r.bottom - gap - pad, top: r.top - gap - pad, right: vw - r.right - gap - pad, left: r.left - gap - pad };
  const flip = { top: "bottom", bottom: "top", left: "right", right: "left" };
  let s = side;
  let a = align;
  if (room[s] < (s === "top" || s === "bottom" ? h : w) && room[flip[s]] > room[s]) s = flip[s];
  // Beside it but no room either way (a phone): under it instead
  if ((s === "left" || s === "right") && room[s] < w) s = room.bottom >= room.top ? "bottom" : "top";
  let top;
  let left;
  if (s === "top" || s === "bottom") {
    const fit = Math.min(h, Math.max(120, room[s]));
    top = s === "bottom" ? r.bottom + gap : r.top - gap - fit;
    left = a === "start" ? r.left : a === "end" ? r.right - w : r.left + r.width / 2 - w / 2;
    if (a === "start" && left + w > vw - pad && r.right - w >= pad) (a = "end"), (left = r.right - w);
    else if (a === "end" && left < pad && r.left + w <= vw - pad) (a = "start"), (left = r.left);
    left = Math.min(Math.max(pad, left), vw - pad - w);
    if (h > fit) el.style.maxHeight = `${fit}px`;
  } else {
    left = s === "right" ? r.right + gap : r.left - gap - w;
    top = a === "start" ? r.top : a === "end" ? r.bottom - h : r.top + r.height / 2 - h / 2;
    if (a === "start" && top + h > vh - pad && r.bottom - h >= pad) (a = "end"), (top = r.bottom - h);
    else if (a === "end" && top < pad && r.top + h <= vh - pad) (a = "start"), (top = r.top);
    top = Math.min(Math.max(pad, top), Math.max(pad, vh - pad - h));
    if (h > vh - 2 * pad) el.style.maxHeight = `${vh - 2 * pad}px`;
  }
  el.style.top = `${Math.round(top)}px`;
  el.style.left = `${Math.round(left)}px`;
  el.dataset.side = s;
  el.dataset.align = a;
}

// What woodnote hears on its own. An outside press on one of these makes its own sound, so the closing stays quiet.
const HEARD =
  "a[href], button, input[type='button'], input[type='submit'], input[type='reset'], input[type='checkbox'], input[type='radio'], " +
  "[role='button'], [role='tab'], [role='option'], [role='radio'], [role='switch'], [role='checkbox'], [role='menuitem'], " +
  "[role='menuitemcheckbox'], [role='menuitemradio'], summary, label";
function heardElsewhere(e) {
  const el = e.button === 0 ? e.target?.closest?.(HEARD) : null;
  if (!el || el.closest("[data-sound='none']") || el.matches(":disabled, [aria-disabled='true']")) return false;
  if (el.tagName !== "LABEL") return true;
  const control = el.control;
  return !!control && (control.type === "checkbox" || control.type === "radio") && !control.disabled;
}
