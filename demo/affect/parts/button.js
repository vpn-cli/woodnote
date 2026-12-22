// Button, from affectUI (MIT, © 2026 Florian Höller), ported to plain HTML.

// Shown in place of the left icon while loading
const SPINNER =
  '<svg class="ui-button__spinner" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">' +
  '<circle cx="12" cy="12" r="8.5" opacity="0.2"></circle><path d="M12 3.5a8.5 8.5 0 0 1 8.5 8.5"></path></svg>';
// The "done" icon a busy button shows once its work is finished
const CHECK =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">' +
  '<path d="M5 12.5l4.5 4.5L19 7.5"></path></svg>';

const state = new WeakMap();
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The icon before the label (the one the spinner stands in for), if there is one */
function leftIcon(btn) {
  const label = btn.querySelector(":scope > .ui-button__label");
  const el = label ? label.previousElementSibling : btn.querySelector(":scope > .ui-button__icon");
  return el?.classList.contains("ui-button__icon") ? el : null;
}

/** A new part, so its enter animation plays again (React remounts it under a new key) */
function iconPart(html) {
  const span = document.createElement("span");
  span.className = "ui-button__icon";
  span.setAttribute("aria-hidden", "true");
  span.innerHTML = html;
  return span;
}
function labelPart(text) {
  const span = document.createElement("span");
  span.className = "ui-button__label";
  span.dataset.text = text;
  span.dir = "auto";
  span.textContent = text;
  return span;
}

/**
 * Changes the label, the left icon or the loading state. The width glides to its new size and only the
 * parts that changed blur in, as in the React version.
 */
export function updateButton(btn, next) {
  const s = state.get(btn);
  if (!s) return;
  const from = btn.getBoundingClientRect().width;
  const was = { label: s.label, iconKey: s.loading && s.icon ? "spinner" : s.iconKey };
  Object.assign(s, next);
  const iconKey = s.loading && s.icon ? "spinner" : s.iconKey;

  if (iconKey !== was.iconKey) {
    const old = leftIcon(btn);
    if (!s.icon) old?.remove();
    else if (old) old.replaceWith(iconPart(s.loading ? SPINNER : s.icon));
    else btn.prepend(iconPart(s.loading ? SPINNER : s.icon));
  }
  if (s.label !== was.label) {
    btn.querySelector(":scope > .ui-button__label")?.replaceWith(labelPart(s.label));
  }
  btn.toggleAttribute("data-loading", s.loading);
  // Busy blocks presses, so they are silent and do nothing until it's done
  if (s.loading) {
    btn.setAttribute("aria-busy", "true");
    btn.setAttribute("aria-disabled", "true");
  } else {
    btn.removeAttribute("aria-busy");
    btn.removeAttribute("aria-disabled");
  }

  const width = btn.getBoundingClientRect().width;
  const changed = iconKey !== was.iconKey || s.label !== was.label;
  if (!changed || !from || Math.abs(from - width) < 0.5 || reduced()) return;
  btn.animate([{ width: `${from}px` }, { width: `${width}px` }], {
    duration: 480,
    easing: "cubic-bezier(0.25, 1, 0.5, 1)",
  });
}

export function initButton(root, play) {
  for (const btn of root.querySelectorAll(".ui-button:not([data-button-bound])")) {
    btn.setAttribute("data-button-bound", "");
    state.set(btn, {
      label: btn.querySelector(":scope > .ui-button__label")?.textContent ?? "",
      icon: leftIcon(btn)?.innerHTML ?? "",
      iconKey: "icon",
      loading: btn.hasAttribute("data-loading"),
    });

    // Nothing animates on the first render; label and icon changes blur in after that
    requestAnimationFrame(() => btn.setAttribute("data-ready", ""));

    // A label cut short shows its full text on hover
    btn.addEventListener("pointerenter", () => {
      const part = btn.querySelector(":scope > .ui-button__label");
      if (part && !btn.title) part.title = part.scrollWidth > part.clientWidth + 1 ? part.textContent : "";
    });

    // Loading blocks clicks, ahead of any other handler on the button
    btn.addEventListener(
      "click",
      (event) => {
        if (!state.get(btn).loading) return;
        event.preventDefault();
        event.stopImmediatePropagation();
      },
      true
    );

    // data-busy-ms: a press shows the loading state that long, then success, then the label it started with
    const busyMs = Number(btn.dataset.busyMs);
    if (!busyMs) continue;
    const rest = { label: state.get(btn).label, icon: state.get(btn).icon, iconKey: "icon" };
    const done = btn.dataset.doneLabel;
    let timer = 0;
    btn.addEventListener("click", () => {
      clearTimeout(timer);
      updateButton(btn, { ...rest, loading: true });
      timer = setTimeout(() => {
        // The press was heard as a tap; finishing is heard as success
        play("success");
        if (!done) return updateButton(btn, { loading: false });
        updateButton(btn, { loading: false, label: done, icon: CHECK, iconKey: "done" });
        timer = setTimeout(() => updateButton(btn, rest), 1600);
      }, busyMs);
    });
  }
}
