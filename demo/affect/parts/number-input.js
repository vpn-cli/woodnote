// number-input, from affectUI (MIT, © 2026 Florian Höller), ported to plain HTML.
// − and + step the value (hold to keep going), the arrow keys, Page Up / Page Down for big steps, Home / End
// for the limits. The value is formatted for the locale when you leave the field and kept between min and max.
// Markup: min and max are the input's aria-valuemin / aria-valuemax; data-step, data-large-step, data-locale
// and data-format (Intl.NumberFormat options as JSON) sit on .ui-nmi.

/** What can be typed: digits, separators, a minus, a percent sign – letters never show up */
const ALLOWED = /[^\d.,'\u2019\s\u00a0\u202f\-\u2212%]/g;

export function initNumberInput(root = document, play = () => {}) {
  for (const field of within(root, ".ui-nmi")) {
    if (field.hasAttribute("data-nmi-bound")) continue;
    field.setAttribute("data-nmi-bound", "");
    bind(field, play);
  }
}

function within(root, selector) {
  const found = [...root.querySelectorAll(selector)];
  if (root.matches?.(selector)) found.unshift(root);
  return found;
}

const numberAttr = (el, name) => {
  const raw = el.getAttribute(name);
  if (raw == null || raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
};

function bind(field, play) {
  const input = field.querySelector(".ui-nmi__input");
  if (!input) return;
  const box = field.querySelector(".ui-nmi__box");
  const minus = field.querySelector('.ui-nmi__step[aria-label="Decrease"]');
  const plus = field.querySelector('.ui-nmi__step[aria-label="Increase"]');
  const hidden = field.querySelector('input[type="hidden"]');
  const prefix = field.querySelector('.ui-nmi__affix[data-side="start"]')?.textContent.trim() ?? "";
  const unit = field.querySelector('.ui-nmi__affix[data-side="end"]')?.textContent.trim() ?? "";

  const lo = numberAttr(input, "aria-valuemin") ?? -Infinity;
  const hi = numberAttr(input, "aria-valuemax") ?? Infinity;
  const step = Number(field.dataset.step);
  const stepSize = step > 0 && Number.isFinite(step) ? step : 1;
  const large = Number(field.dataset.largeStep);
  const bigStep = large > 0 ? large : stepSize * 10;
  const disabled = input.disabled;
  const readOnly = input.readOnly;
  const placeholder = input.placeholder || "";

  let formatOptions = {};
  try {
    formatOptions = field.dataset.format ? JSON.parse(field.dataset.format) : {};
  } catch {}
  let fmt;
  try {
    fmt = new Intl.NumberFormat(field.dataset.locale || undefined, formatOptions);
  } catch {
    fmt = new Intl.NumberFormat(undefined, formatOptions);
  }
  const percent = formatOptions.style === "percent";
  const marks = separators(fmt);

  let num = numberAttr(input, "aria-valuenow");
  // What's typed while the field is being edited; null shows the formatted value
  let draft = null;

  const clamp = (v) => Math.min(hi, Math.max(lo, v));
  const shown = () => draft ?? (num === null ? "" : fmt.format(num));
  const atMin = () => num !== null && num <= lo;
  const atMax = () => num !== null && num >= hi;

  // The note climbs with the value: 0 at min, 10 at max
  const noteFor = (v) =>
    Number.isFinite(lo) && Number.isFinite(hi) && hi > lo ? Math.min(10, Math.max(0, Math.round(((v - lo) / (hi - lo)) * 10))) : 5;
  const heard = () => play("slide", { step: noteFor(num ?? 0) });

  const render = () => {
    const text = shown();
    if (input.value !== text) input.value = text;
    // The value hugs its text, so the unit sits right after it
    input.style.width = `calc(${Math.max(2, (text || placeholder).length)}ch + 2px)`;
    if (num === null) {
      input.removeAttribute("aria-valuenow");
      input.removeAttribute("aria-valuetext");
    } else {
      input.setAttribute("aria-valuenow", String(num));
      input.setAttribute("aria-valuetext", `${prefix}${fmt.format(num)}${unit ? ` ${unit}` : ""}`);
    }
    for (const [btn, dir] of [
      [minus, -1],
      [plus, 1],
    ]) {
      if (!btn) continue;
      const blocked = disabled || readOnly || (dir > 0 ? atMax() : atMin());
      if (blocked) btn.setAttribute("aria-disabled", "true");
      else btn.removeAttribute("aria-disabled");
    }
    if (hidden) hidden.value = num ?? "";
  };

  const set = (next) => {
    const changed = next !== num;
    num = next;
    render();
    if (changed) field.dispatchEvent(new CustomEvent("valuechange", { detail: next, bubbles: true }));
  };

  /** Reads what's typed: the locale's separators, a minus, a percent – null when empty, NaN when it's no number */
  const read = (text) => {
    let t = text.replace(/[\s\u00a0\u202f]/g, "");
    if (t === "") return null;
    if (marks.group) t = t.split(marks.group).join("");
    if (marks.decimal !== ".") t = t.split(marks.decimal).join(".");
    const negative = /^[-−]|[-−]$|^\(.*\)$/.test(t);
    t = t.replace(/[^\d.]/g, "");
    if (t === "" || t === "." || (t.match(/\./g)?.length ?? 0) > 1) return NaN;
    const n = Number(t) * (negative ? -1 : 1);
    return percent ? n / 100 : n;
  };

  /** Takes what's typed: clamped, formatted; something unreadable goes back to the last value */
  const commit = () => {
    if (draft === null) return;
    const parsed = read(draft);
    draft = null;
    if (parsed === null) return set(null);
    if (!Number.isFinite(parsed)) return render();
    set(clamp(round(parsed, stepSize)));
  };

  /** One step up or down from the current (or typed) value, onto the step grid. True when the value moved. */
  const nudge = (dir, by = stepSize) => {
    if (disabled || readOnly) return false;
    const typed = draft !== null ? read(draft) : num;
    const base = typed !== null && Number.isFinite(typed) ? typed : null;
    // An empty field starts at min (or 0) – the first press doesn't skip a step
    const origin = Number.isFinite(lo) ? lo : 0;
    let next;
    if (base === null) next = clamp(Number.isFinite(lo) ? lo : 0);
    else if (by !== stepSize) next = clamp(round(origin + Math.round((base + dir * by - origin) / stepSize) * stepSize, stepSize));
    else {
      const k = (base - origin) / by;
      // Off the grid: the first step lands on it instead of jumping past
      const snapped = dir > 0 ? Math.floor(k + 1e-9) + 1 : Math.ceil(k - 1e-9) - 1;
      next = clamp(round(origin + snapped * by, by));
    }
    const wasTyping = draft !== null;
    draft = null;
    // Already at the limit: nothing moves
    if (next === base) {
      if (wasTyping) set(next);
      else render();
      return false;
    }
    set(next);
    roll(input, dir);
    return true;
  };

  // Hold − or + to keep stepping: a pause, then faster
  let hold = null;
  const stop = () => {
    if (hold) window.clearTimeout(hold.timer);
    hold = null;
  };
  const press = (dir) => {
    stop();
    if (nudge(dir)) heard();
    // Stops at the limit, so a held button doesn't keep firing at nothing
    if (dir > 0 ? atMax() : atMin()) return;
    const tick = (delay) => {
      hold = {
        dir,
        timer: window.setTimeout(() => {
          if (nudge(dir)) heard();
          if (dir > 0 ? atMax() : atMin()) return stop();
          // After the first pause it repeats quickly and speeds up a little
          tick(delay >= 400 ? 120 : Math.max(40, delay * 0.9));
        }, delay),
      };
    };
    tick(400);
  };

  for (const [btn, dir] of [
    [minus, -1],
    [plus, 1],
  ]) {
    if (!btn) continue;
    const blocked = () => disabled || readOnly || (dir > 0 ? atMax() : atMin());
    // Keeps the caret in the field while you click, and starts the hold-to-repeat
    btn.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      if (disabled || readOnly) return;
      // Pressed at the limit: one dull note, and no repeat
      if (blocked()) return play("key-miss");
      press(dir);
    });
    btn.addEventListener("pointerup", stop);
    btn.addEventListener("pointerleave", stop);
    btn.addEventListener("pointercancel", stop);
    btn.addEventListener("contextmenu", (e) => e.preventDefault());
    // Enter or Space on a focused button (pointer clicks are handled above)
    btn.addEventListener("click", (e) => {
      if (e.detail !== 0 || disabled || readOnly) return;
      if (blocked()) return play("key-miss");
      if (nudge(dir)) heard();
    });
  }

  // A click anywhere on the box – the unit, the padding – puts the caret in the input
  box?.addEventListener("pointerdown", (e) => {
    if (e.target === input || e.target.closest("button")) return;
    e.preventDefault();
    input.focus();
  });

  input.addEventListener("input", () => {
    const raw = input.value;
    const clean = raw.replace(ALLOWED, "");
    if (clean !== raw) {
      // Letters are dropped where they were typed, and the caret stays put
      const caret = raw.slice(0, input.selectionStart ?? raw.length).replace(ALLOWED, "").length;
      input.value = clean;
      input.setSelectionRange(caret, caret);
    }
    draft = clean;
    render();
  });
  input.addEventListener("blur", commit);
  input.addEventListener("keydown", (e) => {
    if (e.defaultPrevented || e.isComposing) return;
    const keys = {
      ArrowUp: () => nudge(1),
      ArrowDown: () => nudge(-1),
      PageUp: () => nudge(1, bigStep),
      PageDown: () => nudge(-1, bigStep),
      Enter: () => commit(),
      Escape: () => {
        draft = null;
        render();
      },
    };
    const jump = (to, dir) => () => {
      draft = null;
      const moved = to !== num;
      set(to);
      roll(input, dir);
      return moved;
    };
    if (Number.isFinite(lo)) keys.Home = jump(lo, -1);
    if (Number.isFinite(hi)) keys.End = jump(hi, 1);
    const run = keys[e.key];
    if (!run || readOnly) return;
    // Enter still submits the form; Escape only counts while something was typed
    if (e.key === "Escape" && draft === null) return;
    if (e.key !== "Enter") e.preventDefault();
    const moved = run();
    if (e.key === "Enter" || e.key === "Escape") return;
    if (moved) heard();
    // At the limit already: one dull note, not one per auto-repeat
    else if (!e.repeat) play("key-miss");
  });

  render();
}

/** The locale's group and decimal marks */
function separators(fmt) {
  const parts = fmt.formatToParts(-12345.6789);
  return {
    group: parts.find((p) => p.type === "group")?.value ?? "",
    decimal: parts.find((p) => p.type === "decimal")?.value ?? ".",
  };
}

/** Rounds away float noise (0.1 + 0.2) to the step's own decimals, at least 10 */
function round(v, step) {
  const places = Math.max(10, (String(step).split(".")[1] ?? "").length);
  return Number(v.toFixed(Math.min(places, 15)));
}

/** The one motion: the new value rolls in from the direction it moved */
function roll(el, dir) {
  if (!el || typeof el.animate !== "function") return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  el.animate(
    [
      { transform: `translateY(${dir * 5}px)`, opacity: 0.35, filter: "blur(1.5px)" },
      { transform: "none", opacity: 1, filter: "none" },
    ],
    { duration: 220, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
  );
}
