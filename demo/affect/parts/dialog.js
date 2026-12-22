// Dialog, from affectUI (MIT, © 2026 Florian Höller), ported to plain HTML.
// A native <dialog> opened with showModal(), so it sits in the top layer, the page behind it is inert and the browser
// keeps the focus inside. Escape and a press on the backdrop close it, the focus goes to the first control and back to
// what opened it, and the page under it stops scrolling. On phones it becomes a sheet from the bottom.
// AlertDialog is the same element with role="alertdialog": no backdrop close, the focus on the safe action.

/** How long the way out takes – the backdrop and the card fade, a sheet slides down */
const EXIT_MS = 200;

export function initDialog(root, play) {
  for (const el of root.querySelectorAll("dialog.ui-dlg")) {
    if (el.hasAttribute("data-bound")) continue;
    el.setAttribute("data-bound", "");
    bind(el, play);
  }
}

function bind(el, play) {
  const alert = el.getAttribute("role") === "alertdialog";
  const panel = el.querySelector(".ui-dlg__panel");
  const triggers = el.id ? [...el.ownerDocument.querySelectorAll(`[data-dialog="${CSS.escape(el.id)}"]`)] : [];
  // AlertDialog's own two buttons: the safe one, and the one that confirms
  const safe = alert ? el.querySelector(".ui-dlg__foot .ui-dlg__btn:not([data-tone])") : null;
  const confirm = alert ? el.querySelector(".ui-dlg__foot .ui-dlg__btn[data-tone]") : null;
  let open = false;
  let leaving = false;
  let busy = false;
  let opener = null;
  let teardown = null;
  let exitTimer = 0;

  const finish = () => {
    window.clearTimeout(exitTimer);
    leaving = false;
    el.removeAttribute("data-leaving");
    const undo = teardown;
    teardown = null;
    undo?.();
  };

  const setOpen = (next) => {
    if (next === open) return;
    open = next;
    for (const t of triggers) t.setAttribute("aria-expanded", String(next));
    if (next) {
      // A new open during the way out picks it up again
      if (leaving && el.open) {
        window.clearTimeout(exitTimer);
        leaving = false;
        el.removeAttribute("data-leaving");
      } else {
        if (leaving) finish();
        enter();
      }
    } else if (teardown) {
      // Shown through the way out, then closed
      leaving = true;
      el.setAttribute("data-leaving", "");
      exitTimer = window.setTimeout(finish, reduced() ? 0 : EXIT_MS);
    }
  };

  /** Escape, a press on the backdrop: the press makes no sound of its own, so the closing is played here */
  const dismiss = () => {
    if (!open || leaving || busy) return;
    play("close");
    setOpen(false);
  };

  const setBusy = (next) => {
    busy = next;
    if (next) el.setAttribute("aria-busy", "true");
    else el.removeAttribute("aria-busy");
    if (safe) safe.disabled = next;
    if (!confirm) return;
    confirm.toggleAttribute("data-busy", next);
    if (next) confirm.setAttribute("aria-disabled", "true");
    else confirm.removeAttribute("aria-disabled");
    let spin = confirm.querySelector(".ui-dlg__spin");
    if (next && !spin) {
      spin = document.createElement("span");
      spin.className = "ui-dlg__spin";
      spin.setAttribute("aria-hidden", "true");
      confirm.append(spin);
    } else if (!next) spin?.remove();
  };

  // Open: into the top layer, the page locked, the focus inside; closed: all undone
  const enter = () => {
    const back = opener ?? document.activeElement;
    opener = null;
    if (!el.open) el.showModal();
    lockScroll();
    const target =
      safe ??
      el.querySelector("[data-autofocus]") ??
      firstControl(el.querySelector(".ui-dlg__body")) ??
      firstControl(el.querySelector(".ui-dlg__foot")) ??
      firstControl(el) ??
      panel;
    target?.focus({ preventScroll: true });

    // Escape inside an open list (a select or menu in the dialog) closes only that list: the browser's close request
    // it sets off is ignored, and the next Escape closes the dialog
    let listEscape = false;
    let listTimer = 0;
    const inOpenList = (t) => {
      const hit = t instanceof Element ? t.closest('[aria-expanded="true"], :popover-open') : null;
      return !!hit && hit !== el && el.contains(hit);
    };
    const cancel = (e) => {
      e.preventDefault();
      if (listEscape) {
        listEscape = false;
        return;
      }
      dismiss();
    };
    // Closed by the browser itself (a second Escape): while busy it opens again
    const closed = () => {
      if (el.open) return;
      if (busy) return el.showModal();
      if (open && !leaving) play("close");
      open = false;
      for (const t of triggers) t.setAttribute("aria-expanded", "false");
      finish();
    };
    const key = (e) => {
      if (e.key !== "Escape") return;
      if (inOpenList(e.target)) {
        listEscape = true;
        window.clearTimeout(listTimer);
        listTimer = window.setTimeout(() => (listEscape = false));
        return;
      }
      // Keeps a page's own Escape (closing a detail view) from firing as well
      e.stopPropagation();
    };
    el.addEventListener("cancel", cancel);
    el.addEventListener("close", closed);
    el.addEventListener("keydown", key);
    teardown = () => {
      window.clearTimeout(listTimer);
      el.removeEventListener("cancel", cancel);
      el.removeEventListener("close", closed);
      el.removeEventListener("keydown", key);
      const inside = el.contains(document.activeElement);
      if (el.open) el.close();
      unlockScroll();
      const at = document.activeElement;
      if (back?.isConnected && (inside || !at || at === document.body)) back.focus({ preventScroll: true });
    };
  };

  for (const t of triggers) {
    t.addEventListener("click", (e) => {
      if (e.defaultPrevented) return;
      // Remembered, so the focus comes back to it even in Safari
      opener = e.currentTarget;
      setOpen(true);
    });
  }

  // The ×, and the buttons the page wires to close it (Cancel, Save); their own data-sound is heard on the press
  for (const b of el.querySelectorAll(".ui-dlg__close, [data-close]")) b.addEventListener("click", () => setOpen(false));
  safe?.addEventListener("click", () => {
    if (!busy) setOpen(false);
  });
  // Confirmed: data-wait keeps it open with a busy button for that long, as a promise from onConfirm would
  confirm?.addEventListener("click", () => {
    if (busy) return;
    const wait = Number(confirm.dataset.wait);
    if (!wait) return setOpen(false);
    setBusy(true);
    window.setTimeout(() => {
      setBusy(false);
      setOpen(false);
    }, wait);
  });

  // A press that starts and ends on the backdrop closes it; when it can't, the card gives a small nudge instead
  let downOnBackdrop = false;
  el.addEventListener("pointerdown", (e) => (downOnBackdrop = e.target === el));
  el.addEventListener("click", (e) => {
    const hit = downOnBackdrop && e.target === el;
    downOnBackdrop = false;
    if (!hit || !open || leaving) return;
    if (!alert && !busy) return dismiss();
    if (!reduced()) panel?.animate([{ transform: "scale(1)" }, { transform: "scale(1.012)" }, { transform: "scale(1)" }], { duration: 240, easing: "ease-out" });
    play("warning");
  });
}

/* ---------- Helpers ---------- */

const reduced = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

const FOCUSABLE = "input, textarea, select, button, [href], [tabindex], [contenteditable='true']";

/** The controls inside that are shown and reachable by Tab */
const controls = (root) =>
  root ? [...root.querySelectorAll(FOCUSABLE)].filter((el) => el.tabIndex >= 0 && !el.disabled && el.getClientRects().length > 0) : [];
const firstControl = (root) => controls(root)[0] ?? null;

/** The page stops scrolling while a dialog is open – counted, so stacked dialogs unlock only once the last closes */
let locks = 0;
let saved = null;
function lockScroll() {
  if (locks++ > 0) return;
  const html = document.documentElement;
  // The scrollbar's room is kept, so the page doesn't shift sideways
  const bar = window.innerWidth - html.clientWidth;
  saved = { overflow: html.style.overflow, gutter: html.style.scrollbarGutter };
  html.style.overflow = "hidden";
  if (bar > 0) html.style.scrollbarGutter = "stable";
}
function unlockScroll() {
  if (--locks > 0 || !saved) return;
  locks = 0;
  const html = document.documentElement;
  html.style.overflow = saved.overflow;
  html.style.scrollbarGutter = saved.gutter;
  saved = null;
}
