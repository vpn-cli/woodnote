// Dropdown Menu, from affectUI (MIT, © 2026 Florian Höller), ported to plain HTML.
// A menu of actions or choices that opens from any trigger: checks for choices, red items for what can't be undone and
// submenus that open to the side. One soft highlight glides to the row under the pointer or the arrow keys; typing a
// letter jumps to the item. The menu sits in the top layer, so no overflow cuts it, and it flips to whichever side has room.

const CHECK =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<path class="ui-dm__tick" d="M5 14 8.5 17.5 19 6.5" pathLength="1"></path></svg>';

export function initDropdownMenu(root, play) {
  for (const anchor of root.querySelectorAll(".ui-dm")) {
    if (anchor.hasAttribute("data-bound")) continue;
    const panel = anchor.querySelector(":scope > .ui-dm__panel");
    const trigger = triggerOf(anchor, panel);
    const menu = panel?.querySelector(":scope > .ui-dm__list");
    if (!trigger || !menu) continue;
    anchor.setAttribute("data-bound", "");
    bind(anchor, panel, menu, trigger, play);
  }
}

function bind(anchor, panel, menu, trigger, play) {
  const side = panel.dataset.side || "bottom";
  const align = panel.dataset.align || "start";
  let open = false;
  // Where the focus goes when it opens: a pointer click puts it on the menu, Enter or Space on the first item
  let start = "first";
  let unmount = null;

  // A trigger that doesn't say so still says it opens a menu
  if (!trigger.hasAttribute("aria-haspopup")) trigger.setAttribute("aria-haspopup", "menu");
  trigger.setAttribute("aria-expanded", "false");

  /** focusBack: after the pick (unless the pick moved the focus) · "now": Escape and Tab – Tab then moves on from the trigger */
  const close = (focusBack) => {
    if (focusBack === "now") trigger.focus({ preventScroll: true });
    setOpen(false);
    if (focusBack === true) refocus(trigger);
  };
  const top = level(menu, { trigger, play, onPick: () => close(true), onClose: close });

  const mount = () => {
    trigger.setAttribute("aria-controls", menu.id);
    panel.dataset.side = side;
    panel.dataset.align = align;
    panel.hidden = false;
    showLayer(panel);
    // Next to the trigger, before paint; it follows on scroll and resize
    const update = () => place(panel, anchor.getBoundingClientRect(), side, align, 6);
    update();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    ro?.observe(panel);
    // A press anywhere else closes it, without taking the focus back
    const down = (e) => {
      if (anchor.contains(e.target)) return;
      close(false);
      if (!heardElsewhere(e)) play("collapse");
    };
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    document.addEventListener("pointerdown", down, true);
    unmount = () => {
      // The menu is gone: a hidden row would keep the focus until the next frame, so it lets go now
      if (panel.contains(document.activeElement)) document.activeElement.blur();
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
      document.removeEventListener("pointerdown", down, true);
      ro?.disconnect();
      top.reset();
      hideLayer(panel);
      panel.hidden = true;
      panel.style.top = panel.style.left = panel.style.maxHeight = "";
      trigger.removeAttribute("aria-controls");
    };
    // The focus moves in: onto the checked item (or the first, or the last after ↑), or onto the menu after a click
    if (start === "menu") return menu.focus({ preventScroll: true });
    const rows = itemsOf(menu);
    const checked = rows.find((r) => r.getAttribute("aria-checked") === "true");
    focusRow((start === "last" ? rows[rows.length - 1] : (checked ?? rows[0])) ?? menu);
  };

  const setOpen = (next) => {
    if (next === open) return;
    open = next;
    trigger.setAttribute("aria-expanded", String(next));
    if (next) mount();
    else {
      unmount?.();
      unmount = null;
    }
  };

  trigger.addEventListener("click", (e) => {
    start = e.detail ? "menu" : "first";
    setOpen(!open);
  });
  // ↓ or ↑ on the closed trigger opens it, like Enter and Space do; the key makes no click, so the opening is played here
  anchor.addEventListener("keydown", (e) => {
    if (open || (e.key !== "ArrowDown" && e.key !== "ArrowUp") || panel.contains(e.target)) return;
    e.preventDefault();
    start = e.key === "ArrowUp" ? "last" : "first";
    play("expand");
    setOpen(true);
  });
  // Tabbing away from the trigger and its menu closes it
  anchor.addEventListener("focusout", (e) => {
    const to = e.relatedTarget;
    if (open && to && !anchor.contains(to)) close(false);
  });
}

/* ---------- One level of the menu: the root, or a submenu ---------- */

const levels = new WeakMap();

function level(list, ctx) {
  const known = levels.get(list);
  if (known) return known;
  const { trigger, play, onPick, onClose, onBack } = ctx;
  let glow = null;
  /** The open submenu: the index of its item, whether the keyboard stepped into it, and how to close it */
  let sub = null;
  let timer = 0;
  /** What the timer will do: open the submenu of this index, or -1 to close the open one */
  let pending = null;
  const typed = { text: "", at: 0 };

  const rowAt = (i) => list.querySelector(`:scope > [data-index="${i}"]`);
  const off = (row) => row.getAttribute("aria-disabled") === "true";
  const stopTimer = () => {
    window.clearTimeout(timer);
    pending = null;
  };
  const later = (fn, ms, what) => {
    window.clearTimeout(timer);
    pending = what;
    timer = window.setTimeout(() => {
      pending = null;
      fn();
    }, ms);
  };

  // One soft highlight that glides between the rows; it follows the focus
  const setGlow = (row) => {
    if (!row) {
      glow?.remove();
      glow = null;
      return;
    }
    if (!glow) {
      glow = document.createElement("span");
      glow.className = "ui-dm__glow";
      glow.setAttribute("aria-hidden", "true");
      list.prepend(glow);
    }
    glow.toggleAttribute("data-danger", row.hasAttribute("data-danger"));
    glow.style.transform = `translateY(${row.offsetTop}px)`;
    glow.style.height = `${row.offsetHeight}px`;
  };

  const closeSub = () => {
    if (!sub) return;
    const s = sub;
    sub = null;
    s.close();
  };
  const openSub = (index, focus) => {
    stopTimer();
    if (sub?.index === index) {
      // Already open from a hover: the keyboard steps into it right away
      if (focus) {
        sub.focus = true;
        focusRow(itemsOf(sub.list)[0]);
      }
      return;
    }
    closeSub();
    const row = rowAt(index);
    const panel = document.getElementById(row?.dataset.submenu ?? "");
    const subList = panel?.querySelector(":scope > .ui-dm__list");
    if (!row || !subList) return;
    const inner = level(subList, { trigger, play, onPick, onClose, onBack: back });
    row.setAttribute("aria-expanded", "true");
    row.setAttribute("aria-controls", subList.id);
    row.setAttribute("data-open", "");
    panel.hidden = false;
    showLayer(panel);
    // Its first item lines up with the item that opened it: the panel's padding sits above it
    const update = () => {
      const r = row.getBoundingClientRect();
      place(panel, new DOMRect(r.left - 4, r.top - 4, r.width + 8, r.height + 8), "right", "start", 4);
    };
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    panel.addEventListener("pointerenter", stopTimer);
    sub = {
      index,
      focus,
      list: subList,
      close: () => {
        window.removeEventListener("resize", update);
        window.removeEventListener("scroll", update, true);
        panel.removeEventListener("pointerenter", stopTimer);
        inner.reset();
        hideLayer(panel);
        panel.hidden = true;
        panel.style.top = panel.style.left = panel.style.maxHeight = "";
        row.setAttribute("aria-expanded", "false");
        row.removeAttribute("aria-controls");
        row.removeAttribute("data-open");
      },
    };
    if (focus) focusRow(itemsOf(subList)[0]);
  };
  // ← or Escape in the submenu: back to the item that opened it
  const back = () => {
    const at = sub?.index;
    if (at != null) focusRow(rowAt(at));
    closeSub();
  };

  const activate = (i, keyboard) => {
    const row = rowAt(i);
    if (!row || off(row)) return;
    if (row.dataset.submenu) {
      if (!keyboard && sub?.index === i && !sub.focus) closeSub();
      else openSub(i, keyboard);
      return;
    }
    choose(row, trigger);
    if (!row.hasAttribute("data-keep-open")) onPick();
  };

  // Typing letters jumps to the next item that starts with them
  const typeahead = (key) => {
    const now = Date.now();
    typed.text = now - typed.at > 700 ? key : typed.text + key;
    typed.at = now;
    const q = typed.text.toLowerCase();
    const rows = itemsOf(list);
    const at = rows.indexOf(document.activeElement);
    const from = q.length === 1 ? at + 1 : Math.max(at, 0);
    for (let k = 0; k < rows.length; k++) {
      const row = rows[(from + k) % rows.length];
      if (labelOf(row).toLowerCase().startsWith(q)) return focusRow(row);
    }
  };

  list.addEventListener("keydown", (e) => {
    const rows = itemsOf(list);
    const at = rows.indexOf(document.activeElement);
    const index = at >= 0 ? Number(rows[at].dataset.index) : -1;
    const row = at >= 0 ? rows[at] : null;
    const stop = () => {
      e.preventDefault();
      e.stopPropagation();
    };
    const go = (i) => {
      stop();
      // Moving on from an item closes a submenu the pointer had opened
      closeSub();
      if (rows.length) focusRow(rows[(i + rows.length) % rows.length]);
    };
    switch (e.key) {
      case "ArrowDown":
        return go(at + 1);
      case "ArrowUp":
        return go(at < 0 ? -1 : at - 1);
      case "Home":
      case "PageUp":
        return go(0);
      case "End":
      case "PageDown":
        return go(-1);
      case "ArrowRight":
        if (row?.dataset.submenu) {
          stop();
          if (sub?.index !== index) play("expand");
          openSub(index, true);
        }
        return;
      case "ArrowLeft":
        if (onBack) {
          stop();
          play("collapse");
          onBack();
        }
        return;
      case "Escape":
        stop();
        play("collapse");
        return onBack ? onBack() : onClose("now");
      case "Enter":
      case " ": {
        stop();
        if (e.key === " " && Date.now() - typed.at < 700) return typeahead(" ");
        // Items aren't buttons, so a key makes no click for woodnote to hear: the key plays what a press would
        if (row && !off(row)) {
          const cue = row.dataset.submenu ? (sub?.index === index ? null : { name: "expand" }) : cueOf(row);
          if (cue) play(cue.name, { step: cue.step });
        }
        return activate(index, true);
      }
      case "Tab":
        // The focus goes to the trigger first, so Tab moves on from there
        play("collapse");
        return onClose("now");
      default:
        if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
          stop();
          typeahead(e.key);
        }
    }
  });

  // The highlight follows the focused row – the pointer focuses the row it is on
  list.addEventListener("focusin", (e) => {
    const row = e.target;
    setGlow(row === list || row.parentElement !== list ? null : row);
  });
  list.addEventListener("focusout", (e) => {
    const to = e.relatedTarget;
    if (!to || to.parentElement !== list) setGlow(null);
  });
  list.addEventListener("pointerleave", () => {
    stopTimer();
    // The pointer left: the highlight goes, the keys start again from the menu
    if (list.contains(document.activeElement) && document.activeElement !== list) list.focus({ preventScroll: true });
  });

  for (const row of list.querySelectorAll(":scope > .ui-dm__item")) {
    const i = Number(row.dataset.index);
    row.addEventListener("pointerdown", (e) => e.preventDefault());
    row.addEventListener("pointermove", () => {
      if (off(row)) {
        if (document.activeElement !== list) list.focus({ preventScroll: true });
        return;
      }
      if (document.activeElement !== row) row.focus({ preventScroll: true });
      // Rest on an item with a submenu to open it; on another item the open one closes after a beat
      if (row.dataset.submenu) {
        if (sub?.index === i) stopTimer();
        else if (pending !== i) later(() => openSub(i, false), 90, i);
      } else if (!sub) stopTimer();
      else if (pending !== -1) later(() => closeSub(), 220, -1);
    });
    row.addEventListener("click", (e) => activate(i, e.detail === 0));
  }

  const api = {
    reset() {
      stopTimer();
      closeSub();
      setGlow(null);
      typed.text = "";
      typed.at = 0;
    },
  };
  levels.set(list, api);
  return api;
}

/* ---------- What the demo's items do (onSelect) ---------- */

function choose(row, trigger) {
  const role = row.getAttribute("role");
  if (role === "menuitemcheckbox") setChecked(row, row.getAttribute("aria-checked") !== "true");
  if (role === "menuitemradio") {
    for (const other of row.parentElement.querySelectorAll(':scope > [role="menuitemradio"]')) setChecked(other, other === row);
    // A trigger that shows the choice, e.g. "Sort: Newest"
    const shown = trigger.querySelector("[data-dm-value]");
    if (shown) shown.textContent = labelOf(row);
  }
  if (row.hasAttribute("data-copy")) navigator.clipboard?.writeText(row.dataset.copy || location.href).catch(() => {});
}

function setChecked(row, on) {
  row.setAttribute("aria-checked", String(on));
  const check = row.querySelector(".ui-dm__check");
  if (check) check.innerHTML = on ? CHECK : "";
}

/* ---------- Helpers ---------- */

const labelOf = (row) => row.querySelector(".ui-dm__text")?.textContent ?? "";

/** The rows of one level that can be focused – not separators, not disabled ones, not a submenu's */
const itemsOf = (menu) => (menu ? [...menu.querySelectorAll(':scope > [role^="menuitem"]:not([aria-disabled="true"])')] : []);

function focusRow(row) {
  if (!row) return;
  row.focus({ preventScroll: true });
  row.scrollIntoView?.({ block: "nearest" });
}

/** The trigger: the anchor's first control that isn't inside the menu */
function triggerOf(anchor, panel) {
  for (const el of anchor.querySelectorAll("button, [href], input, [tabindex]")) if (!panel?.contains(el)) return el;
  return null;
}

/** After a pick the menu is gone – the trigger takes the focus back, unless the pick moved it somewhere (a rename field) */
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
 * Puts a fixed panel next to a rectangle: on the preferred side, or the other one when that has more room; the
 * edge it lines up with switches when it would stick out, and it is pushed inside the window as a last resort.
 * Too tall for the room it gets: it scrolls.
 */
function place(el, r, side, align, gap) {
  const pad = 8;
  // The trigger's width, for a menu that should be at least as wide: min-width: var(--ui-dm-trigger-w)
  el.style.setProperty("--ui-dm-trigger-w", `${Math.round(r.width)}px`);
  const vw = document.documentElement.clientWidth || window.innerWidth;
  const vh = window.innerHeight;
  el.style.maxHeight = "";
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  const room = { bottom: vh - r.bottom - gap - pad, top: r.top - gap - pad, right: vw - r.right - gap - pad, left: r.left - gap - pad };
  const flip = { top: "bottom", bottom: "top", left: "right", right: "left" };
  let s = side;
  let a = align;
  let top;
  let left;
  const vertical = s === "top" || s === "bottom";
  if (room[s] < (vertical ? h : w) && room[flip[s]] > room[s]) s = flip[s];
  if (!vertical && room[s] < w) {
    // No room beside it on a narrow screen: under the row, a little indented
    s = "bottom";
    top = r.bottom - 2;
    left = Math.min(Math.max(pad, r.left + 16), vw - pad - w);
    el.style.maxHeight = `${Math.max(120, vh - top - pad)}px`;
  } else if (s === "top" || s === "bottom") {
    const fit = Math.min(h, Math.max(120, room[s]));
    top = s === "bottom" ? r.bottom + gap : r.top - gap - fit;
    left = a === "start" ? r.left : r.right - w;
    if (a === "start" && left + w > vw - pad && r.right - w >= pad) (a = "end"), (left = r.right - w);
    else if (a === "end" && left < pad && r.left + w <= vw - pad) (a = "start"), (left = r.left);
    left = Math.min(Math.max(pad, left), vw - pad - w);
    if (h > fit) el.style.maxHeight = `${fit}px`;
  } else {
    left = s === "right" ? r.right + gap : r.left - gap - w;
    top = a === "start" ? r.top : r.bottom - h;
    if (top + h > vh - pad) top = Math.max(pad, vh - pad - h);
    if (top < pad) top = pad;
    if (h > vh - 2 * pad) el.style.maxHeight = `${vh - 2 * pad}px`;
  }
  el.style.top = `${Math.round(top)}px`;
  el.style.left = `${Math.round(left)}px`;
  el.dataset.side = s;
  el.dataset.align = a;
}

/** What woodnote's attachSounds plays for a press on an item, for presses it can't hear (Enter on a focused item) */
function cueOf(el) {
  if (el.closest("[data-sound='custom'], [data-sound='none']") || el.matches("[aria-disabled='true']")) return null;
  const named = el.getAttribute("data-sound");
  if (named) return { name: named, step: Number(el.getAttribute("data-sound-step")) || 0 };
  const role = el.getAttribute("role");
  const checked = el.getAttribute("aria-checked");
  if (role === "menuitemcheckbox") return { name: checked === "true" ? "deselect" : "select", step: 2 };
  if (role === "menuitemradio") {
    if (checked === "true") return { name: "tap" };
    const group = el.closest("[role='group']") ?? el.parentElement;
    return { name: "select", step: Math.max(0, [...group.querySelectorAll("[role='menuitemradio']")].indexOf(el)) };
  }
  return { name: "tap" };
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
