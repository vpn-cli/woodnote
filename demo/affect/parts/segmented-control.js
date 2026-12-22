// Segmented Control, from affectUI (MIT, © 2026 Florian Höller), ported to plain HTML.
// A radiogroup (or a tablist) of buttons over a pill that glides to the chosen one. Arrow keys, Home and
// End move and select; the pill can be pressed and dragged across the options.

export function initSegmentedControl(root, play) {
  for (const el of root.querySelectorAll(".ui-seg:not([data-seg-bound])")) {
    el.setAttribute("data-seg-bound", "");
    bind(el, play);
  }
}

function bind(control, play) {
  const scroller = control.querySelector(":scope > .ui-seg__scroller");
  const track = scroller?.querySelector(":scope > .ui-seg__track");
  const pill = track?.querySelector(":scope > .ui-seg__pill");
  if (!track || !pill) return;
  const opts = Array.from(track.querySelectorAll(":scope > .ui-seg__opt"));
  const isTabs = track.getAttribute("role") === "tablist";
  const chosenAttr = isTabs ? "aria-selected" : "aria-checked";
  const underline = control.dataset.variant === "underline";
  const full = control.hasAttribute("data-full");
  const off = () => control.hasAttribute("data-disabled");

  // The option the markup marks as chosen, else the first enabled one
  let current = opts.findIndex((b) => b.hasAttribute("data-active") || b.getAttribute(chosenAttr) === "true");
  if (current < 0) current = opts.findIndex((b) => !b.disabled);
  let gliding = false;
  let glideTimer = 0;
  let press = null;

  /** State to attributes: the chosen one is active, checked (or selected) and the one tab stop */
  const paint = () => {
    const tabbable = current >= 0 ? current : opts.findIndex((b) => !b.disabled);
    opts.forEach((b, i) => {
      const active = i === current;
      b.toggleAttribute("data-active", active);
      b.setAttribute(chosenAttr, String(active));
      b.tabIndex = i === tabbable ? 0 : -1;
      // A tab shows its panel and hides the others
      const panel = isTabs && b.getAttribute("aria-controls");
      const el = panel && control.ownerDocument.getElementById(panel);
      if (el) el.hidden = !active;
    });
  };

  /** Buttons get the width of their content, so a changed label or count makes them – and the control – glide to the new size */
  const measure = () => {
    if (!opts.length) return;
    const cs = getComputedStyle(opts[0]);
    const pad = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
    const widths = opts.map((b) => b.firstElementChild.offsetWidth + pad);
    if (full) {
      track.style.setProperty("--ui-seg-min", `${Math.max(...widths)}px`);
      opts.forEach((b) => (b.style.width = ""));
    } else opts.forEach((b, i) => (b.style.width = `${widths[i]}px`));
  };

  /** Moves the pill (or line) under the active option. Without `animate` it follows at once – unless a glide is still running */
  const place = (animate) => {
    const btn = opts[current];
    if (!btn || !btn.offsetWidth) {
      pill.style.opacity = "0";
      return;
    }
    let x = btn.offsetLeft;
    let w = btn.offsetWidth;
    // The line sits under the text only, not under the whole button
    if (underline) {
      const content = btn.firstElementChild;
      x += content.offsetLeft;
      w = content.offsetWidth;
    }
    const instant = !pill.dataset.ready || (!animate && !gliding);
    const prev = parseFloat(pill.style.left) || 0;
    // The edge facing the target leads, the other one trails – the stretch
    if (!instant && x !== prev) pill.dataset.dir = x > prev ? "right" : "left";
    if (instant) pill.style.transition = "none";
    pill.style.opacity = "1";
    pill.style.left = `${x}px`;
    pill.style.right = `${track.clientWidth - x - w}px`;
    if (instant) {
      pill.dataset.ready = "1";
      void pill.offsetWidth;
      pill.style.transition = "";
    }
  };

  /** Soft edges only on the sides that can scroll */
  const fades = () => {
    const max = scroller.scrollWidth - scroller.clientWidth;
    control.toggleAttribute("data-overflow", max > 1);
    scroller.style.setProperty("--ui-seg-fade-l", scroller.scrollLeft > 1 ? "24px" : "0px");
    scroller.style.setProperty("--ui-seg-fade-r", scroller.scrollLeft < max - 1 ? "24px" : "0px");
  };

  /** Keeps the active option in view when the control scrolls */
  const reveal = (smooth) => {
    const btn = opts[current];
    if (!btn || scroller.scrollWidth <= scroller.clientWidth + 1) return;
    const left = track.offsetLeft + btn.offsetLeft - (scroller.clientWidth - btn.offsetWidth) / 2;
    scroller.scrollTo({ left: Math.max(0, left), behavior: smooth ? "smooth" : "auto" });
  };

  /** Picks option `i`; false if it was already chosen or can't be */
  const select = (i) => {
    const btn = opts[i];
    if (!btn || btn.disabled || off() || i === current) return false;
    current = i;
    paint();
    // A new value: the pill glides there, focus follows if it was inside, and a scrolling control brings it into view
    gliding = true;
    clearTimeout(glideTimer);
    glideTimer = setTimeout(() => (gliding = false), 440);
    place(true);
    reveal(true);
    if (track.contains(document.activeElement)) btn.focus({ preventScroll: true });
    // React's onValueChange: the page learns the new choice (its value, else its place)
    control.dispatchEvent(new CustomEvent("valuechange", { detail: { index: i, value: btn.value || btn.dataset.value || String(i) }, bubbles: true }));
    return true;
  };

  // Sizes: measured now and whenever a label, the container or the font changes
  const sync = () => {
    measure();
    place(false);
    fades();
  };
  paint();
  sync();
  reveal(false);
  // Width transitions only after the first measure, so nothing grows in on load
  requestAnimationFrame(() => control.setAttribute("data-ready", ""));
  // One frame later, so setting widths inside the observer never loops
  let frame = 0;
  const ro = new ResizeObserver(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(sync);
  });
  ro.observe(scroller);
  ro.observe(track);
  track.querySelectorAll(".ui-seg__opt, .ui-seg__content").forEach((el) => ro.observe(el));
  scroller.addEventListener("scroll", fades, { passive: true });

  /* ---------- Keyboard ---------- */

  // woodnote hears these on its own: it plays select when aria-checked (or aria-selected) moves
  track.addEventListener("keydown", (e) => {
    const enabled = opts.filter((b) => !b.disabled);
    if (!enabled.length || off()) return;
    const prevKeys = isTabs ? ["ArrowLeft"] : ["ArrowLeft", "ArrowUp"];
    const nextKeys = isTabs ? ["ArrowRight"] : ["ArrowRight", "ArrowDown"];
    const at = enabled.indexOf(opts[current]);
    let target;
    if (prevKeys.includes(e.key)) target = enabled[(at - 1 + enabled.length) % enabled.length];
    else if (nextKeys.includes(e.key)) target = enabled[(at + 1) % enabled.length];
    else if (e.key === "Home") target = enabled[0];
    else if (e.key === "End") target = enabled[enabled.length - 1];
    if (!target) return;
    e.preventDefault();
    select(opts.indexOf(target));
    target.focus();
  });

  // Keyboard (Enter / Space) and screen readers – pointers are handled on the track
  opts.forEach((b, i) => b.addEventListener("click", () => select(i)));

  /* ---------- Pointer: press feedback and dragging across options ---------- */

  /** The option under (or nearest to) a horizontal pointer position */
  const optionAt = (clientX) => {
    let best = -1;
    let dist = Infinity;
    opts.forEach((b, i) => {
      const r = b.getBoundingClientRect();
      const d = clientX < r.left ? r.left - clientX : clientX > r.right ? clientX - r.right : 0;
      if (d < dist) {
        dist = d;
        best = i;
      }
    });
    return best;
  };

  const endPress = () => {
    press = null;
    control.removeAttribute("data-pressed");
  };

  track.addEventListener("pointerdown", (e) => {
    if (off() || e.button !== 0) return;
    const i = optionAt(e.clientX);
    if (i < 0 || opts[i].disabled) return;
    const touch = e.pointerType === "touch";
    // Touch: picks on lift (so swiping to scroll doesn't pick), but the pill itself can be dragged right away
    const drag = !touch || i === current;
    // woodnote hears a press on an option; one in the gap between options is heard here instead
    const onOption = Boolean(e.target.closest(".ui-seg__opt"));
    press = { id: e.pointerId, touch, drag, x: e.clientX, moved: false, onOption };
    if (drag) control.setAttribute("data-pressed", "");
    if (!touch) {
      if (select(i) && !onOption) play("select", { step: i });
      try {
        track.setPointerCapture(e.pointerId);
      } catch {
        /* capture is a nicety */
      }
    }
  });

  track.addEventListener("pointermove", (e) => {
    const p = press;
    if (!p || p.id !== e.pointerId) return;
    if (!p.moved && Math.abs(e.clientX - p.x) < (p.touch ? 8 : 3)) return;
    p.moved = true;
    if (!p.drag) return;
    // Each option the pill is dragged onto is heard on its own note
    const i = optionAt(e.clientX);
    if (i >= 0 && select(i)) play("select", { step: i });
  });

  track.addEventListener("pointerup", (e) => {
    const p = press;
    if (!p || p.id !== e.pointerId) return;
    if (p.touch && !p.moved) {
      const i = optionAt(e.clientX);
      if (select(i) && !p.onOption) play("select", { step: i });
    }
    endPress();
  });
  track.addEventListener("pointercancel", endPress);
  track.addEventListener("lostpointercapture", endPress);
}
