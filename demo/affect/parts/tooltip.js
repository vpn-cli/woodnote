// Tooltip, from affectUI (MIT, © 2026 Florian Höller), ported to plain HTML.
// A small dark label for one control: it shows on hover after a short wait and at once under keyboard focus, and goes
// on Escape, when the pointer leaves, on blur and on a click. Once one is open, its neighbours show at once (the
// skip-delay window). It lives in the top layer and flips to stay on screen. It never makes a sound.
// Markup: the label (.ui-tip) right after the control it names.

/** A neighbour that opens within this many ms of the last one closing shows at once */
const SKIP = 300;
/** The pointer may cross the gap onto the label without it closing (so it can be read under a magnifier) */
const GRACE = 120;
/** How long a copy button's label says "Copied" */
const DONE_MS = 1200;

/** Only one label at a time on the page – and the skip-delay window that makes neighbours show at once */
const group = { current: null, warmUntil: 0 };

export function initTooltip(root, play) {
  for (const tip of root.querySelectorAll(".ui-tip")) {
    const trigger = tip.previousElementSibling;
    if (!trigger || tip.hasAttribute("data-bound")) continue;
    tip.setAttribute("data-bound", "");
    bind(trigger, tip);
  }
}

function bind(trigger, tip) {
  const side = tip.dataset.side || "top";
  const align = tip.dataset.align || "center";
  const offset = Number(tip.dataset.offset ?? 6);
  const delay = Number(tip.dataset.delay ?? 500);
  const text = tip.querySelector(".ui-tip__text");
  const keys = tip.querySelector(".ui-tip__keys");
  const label = text?.textContent ?? "";
  const ownDescribedBy = trigger.getAttribute("aria-describedby");
  let open = false;
  let timer = 0;
  let doneTimer = 0;
  // After a click or Escape it stays closed until the pointer leaves or the focus goes
  let blocked = false;
  let unmount = null;
  const me = { close: () => change(false) };

  // The trigger points to the label while it shows; when the label only repeats the trigger's own name, screen
  // readers get just the shortcut from it
  const describe = () => {
    const name = (trigger.getAttribute("aria-label") || trigger.textContent || "").trim();
    const quiet = (text?.textContent ?? "").trim() === name;
    const mine = open ? (quiet ? (keys?.id ?? null) : tip.id) : null;
    const ids = [ownDescribedBy, mine].filter(Boolean).join(" ");
    if (ids) trigger.setAttribute("aria-describedby", ids);
    else trigger.removeAttribute("aria-describedby");
  };

  const mount = () => {
    // One at a time: opening this one closes the other
    if (group.current && group.current !== me) group.current.close();
    group.current = me;
    tip.dataset.side = side;
    tip.hidden = false;
    showLayer(tip);
    // Next to the trigger before paint; it follows on scroll and resize
    const update = () => place(tip, trigger, side, align, offset);
    update();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    ro?.observe(tip);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    // Escape closes it first – caught early, so a dialog around it stays open
    const key = (e) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      e.stopPropagation();
      blocked = true;
      change(false);
    };
    window.addEventListener("keydown", key, true);
    unmount = () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("keydown", key, true);
      ro?.disconnect();
      hideLayer(tip);
      tip.hidden = true;
      tip.style.top = tip.style.left = "";
      // Closing opens the skip-delay window
      if (group.current === me) {
        group.current = null;
        group.warmUntil = Date.now() + SKIP;
      }
    };
  };

  const change = (next) => {
    window.clearTimeout(timer);
    if (next === open) return;
    open = next;
    if (next) mount();
    else {
      unmount?.();
      unmount = null;
      // A copy button's label goes back to its name once it is hidden
      window.clearTimeout(doneTimer);
      if (text && text.textContent !== label) text.textContent = label;
    }
    describe();
  };

  const show = (now) => {
    window.clearTimeout(timer);
    if (blocked || !label.trim() || trigger.getAttribute("aria-expanded") === "true") return;
    // A neighbour is open, or one just closed: no wait and no fade
    const warm = (group.current && group.current !== me) || Date.now() < group.warmUntil;
    if (now || warm) {
      tip.toggleAttribute("data-instant", !!warm);
      change(true);
    } else {
      timer = window.setTimeout(() => {
        tip.toggleAttribute("data-instant", false);
        change(true);
      }, Math.max(0, delay));
    }
  };
  const hide = (later = false) => {
    window.clearTimeout(timer);
    if (later) timer = window.setTimeout(() => change(false), GRACE);
    else change(false);
  };

  // The demo's copy button: its own handlers run first, as a child's do in the source, and keep the label up to say
  // "Copied" (preventDefault leaves the tooltip's handlers out of it)
  if (trigger.hasAttribute("data-copy")) {
    trigger.addEventListener("pointerdown", (e) => e.preventDefault());
    trigger.addEventListener("click", (e) => {
      e.preventDefault();
      navigator.clipboard?.writeText(trigger.dataset.copy).catch(() => {});
      if (text) text.textContent = trigger.dataset.copied || "Copied";
      blocked = true;
      if (open) describe();
      else {
        tip.toggleAttribute("data-instant", false);
        change(true);
      }
      window.clearTimeout(doneTimer);
      doneTimer = window.setTimeout(() => change(false), DONE_MS);
    });
  }

  // Touch has no hover: a tap never opens it (the label must not live only in a tooltip)
  trigger.addEventListener("pointerenter", (e) => {
    if (!e.defaultPrevented && e.pointerType !== "touch") show(false);
  });
  trigger.addEventListener("pointerleave", (e) => {
    if (e.defaultPrevented) return;
    blocked = false;
    if (e.pointerType !== "touch") hide(true);
  });
  trigger.addEventListener("pointerdown", (e) => {
    if (e.defaultPrevented) return;
    blocked = true;
    hide();
  });
  trigger.addEventListener("click", (e) => {
    if (e.defaultPrevented) return;
    blocked = true;
    hide();
  });
  // Keyboard focus shows it at once; a click's focus does not
  trigger.addEventListener("focus", () => {
    let visible = true;
    try {
      visible = trigger.matches(":focus-visible");
    } catch {}
    if (visible) show(true);
  });
  trigger.addEventListener("blur", () => {
    blocked = false;
    hide();
  });
  // The pointer can rest on the label itself; leaving it closes it
  tip.addEventListener("pointerenter", () => window.clearTimeout(timer));
  tip.addEventListener("pointerleave", () => hide(true));
}

/* ---------- Helpers ---------- */

/** The top layer, so no overflow cuts it and no z-index fights it */
function showLayer(el) {
  if ("showPopover" in el && !el.matches(":popover-open")) el.showPopover();
}
function hideLayer(el) {
  if ("hidePopover" in el && el.isConnected && el.matches(":popover-open")) el.hidePopover();
}

/**
 * Puts the fixed label next to the trigger: on the preferred side, or the other one when that has more room (beside it
 * with no room either way: above or under it); the edge it lines up with switches when it would stick out, and it is
 * pushed inside the window as a last resort
 */
function place(el, trigger, side, align, gap) {
  const pad = 8;
  const r = trigger.getBoundingClientRect();
  const vw = document.documentElement.clientWidth || window.innerWidth;
  const vh = window.innerHeight;
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  const room = { bottom: vh - r.bottom - gap - pad, top: r.top - gap - pad, right: vw - r.right - gap - pad, left: r.left - gap - pad };
  const flip = { top: "bottom", bottom: "top", left: "right", right: "left" };
  let s = side;
  if (room[s] < (s === "top" || s === "bottom" ? h : w) && room[flip[s]] > room[s]) s = flip[s];
  if ((s === "left" || s === "right") && room[s] < w) s = room.top >= h || room.top >= room.bottom ? "top" : "bottom";
  // start and end follow the reading direction above and below
  const rtl = getComputedStyle(trigger).direction === "rtl";
  const a = (s === "top" || s === "bottom") && rtl && align !== "center" ? (align === "start" ? "end" : "start") : align;
  let top;
  let left;
  if (s === "top" || s === "bottom") {
    top = s === "bottom" ? r.bottom + gap : r.top - gap - h;
    left = a === "start" ? r.left : a === "end" ? r.right - w : r.left + r.width / 2 - w / 2;
    left = Math.min(Math.max(pad, left), vw - pad - w);
  } else {
    left = s === "right" ? r.right + gap : r.left - gap - w;
    top = a === "start" ? r.top : a === "end" ? r.bottom - h : r.top + r.height / 2 - h / 2;
    top = Math.min(Math.max(pad, top), Math.max(pad, vh - pad - h));
  }
  el.style.top = `${Math.round(top)}px`;
  el.style.left = `${Math.round(left)}px`;
  el.dataset.side = s;
}
