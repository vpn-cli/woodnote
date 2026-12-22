// Select, from affectUI (MIT, © 2026 Florian Höller), ported to plain HTML.
// A field that opens a list under it (or above, when there is no room). One soft highlight glides to where the pointer
// or the arrow keys are, typing a letter jumps to an option, and the list sits in the top layer, so no overflow cuts it.

const CHECK =
  '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<path class="ui-sel__tick" d="M5 12.5 9.5 17 19 7" pathLength="1"></path></svg>';

export function initSelect(root, play) {
  for (const field of root.querySelectorAll(".ui-sel")) {
    if (field.hasAttribute("data-bound")) continue;
    const trigger = field.querySelector(".ui-sel__trigger");
    const list = field.querySelector(".ui-sel__list");
    if (!trigger || !list) continue;
    field.setAttribute("data-bound", "");
    bind(field, trigger, list, play);
  }
}

function bind(field, trigger, list, play) {
  const options = [...list.querySelectorAll(".ui-sel__option")];
  const value = trigger.querySelector(".ui-sel__value");
  let open = false;
  let active = -1;
  let glow = null;
  let unlisten = null;
  const typed = { text: "", at: 0 };

  const chosenAt = () => options.findIndex((o) => o.getAttribute("aria-selected") === "true");
  const enabled = (i) => i >= 0 && i < options.length && options[i].getAttribute("aria-disabled") !== "true";
  const first = () => options.findIndex((_, i) => enabled(i));
  const last = () => {
    for (let i = options.length - 1; i >= 0; i--) if (enabled(i)) return i;
    return -1;
  };
  const step = (from, dir) => {
    for (let i = from + dir; i >= 0 && i < options.length; i += dir) if (enabled(i)) return i;
    return from;
  };

  // The highlight glides to the active option, and the list scrolls it into view
  const follow = () => {
    if (!open || active < 0) return;
    const row = options[active];
    if (!glow) {
      glow = document.createElement("span");
      glow.className = "ui-sel__glow";
      glow.setAttribute("aria-hidden", "true");
      list.prepend(glow);
    }
    glow.style.transform = `translateY(${row.offsetTop}px)`;
    glow.style.height = `${row.offsetHeight}px`;
    row.scrollIntoView({ block: "nearest" });
  };
  const setActive = (i) => {
    active = i;
    options.forEach((o, k) => o.toggleAttribute("data-active", k === i));
    if (open && i >= 0) trigger.setAttribute("aria-activedescendant", options[i].id);
    else trigger.removeAttribute("aria-activedescendant");
    follow();
  };

  // Where the list goes: under the field, or above it when there is more room there; as wide as the field
  const measure = () => {
    const r = trigger.getBoundingClientRect();
    const gap = 4;
    const edge = 8;
    const below = window.innerHeight - r.bottom - gap - edge;
    const above = r.top - gap - edge;
    const want = Math.min(list.scrollHeight, 288);
    const up = below < Math.min(want, 160) && above > below;
    const width = Math.max(r.width, 180);
    const left = Math.min(Math.max(edge, r.left), window.innerWidth - width - edge);
    const top = up ? r.top - gap : r.bottom + gap;
    list.style.top = up ? "" : `${top}px`;
    list.style.bottom = up ? `${window.innerHeight - top}px` : "";
    list.style.left = `${left}px`;
    list.style.width = `${width}px`;
    list.style.maxHeight = `${Math.max(120, Math.min(288, up ? above : below))}px`;
    list.toggleAttribute("data-up", up);
    follow();
  };

  const show = (at) => {
    if (trigger.disabled || !options.length) return false;
    const c = chosenAt();
    open = true;
    field.setAttribute("data-open", "");
    trigger.setAttribute("aria-expanded", "true");
    list.hidden = false;
    // The top layer, so no overflow cuts it and no z-index fights it
    if ("showPopover" in list && !list.matches(":popover-open")) list.showPopover();
    measure();
    const update = () => measure();
    // A press anywhere else closes it, without taking the focus back
    const down = (e) => {
      if (trigger.contains(e.target) || list.contains(e.target)) return;
      hide(false);
      if (!heardElsewhere(e)) play("collapse");
    };
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    document.addEventListener("pointerdown", down, true);
    unlisten = () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
      document.removeEventListener("pointerdown", down, true);
    };
    setActive(at ?? (enabled(c) ? c : first()));
    return true;
  };

  const hide = (focusBack = true) => {
    if (open) {
      open = false;
      unlisten?.();
      unlisten = null;
      field.removeAttribute("data-open");
      trigger.setAttribute("aria-expanded", "false");
      setActive(-1);
      glow?.remove();
      glow = null;
      if ("hidePopover" in list && list.matches(":popover-open")) list.hidePopover();
      list.hidden = true;
      list.scrollTop = 0;
      for (const p of ["top", "bottom", "left", "width", "maxHeight"]) list.style[p] = "";
      list.removeAttribute("data-up");
    }
    if (focusBack) trigger.focus({ preventScroll: true });
  };

  // The chosen option: its check, and its label and icon in the field
  const choose = (i) => {
    const o = options[i];
    const changed = o.getAttribute("aria-selected") !== "true";
    options.forEach((other, k) => {
      other.setAttribute("aria-selected", String(k === i));
      const check = other.querySelector(".ui-sel__check");
      if (check) check.innerHTML = k === i ? CHECK : "";
    });
    const label = o.querySelector(".ui-sel__option-label")?.textContent ?? "";
    value.textContent = label;
    value.title = label;
    value.removeAttribute("data-empty");
    const icon = o.querySelector(".ui-sel__icon");
    let own = trigger.querySelector(":scope > .ui-sel__icon");
    if (icon) {
      if (!own) {
        own = document.createElement("span");
        own.className = "ui-sel__icon";
        own.setAttribute("aria-hidden", "true");
        trigger.prepend(own);
      }
      own.innerHTML = icon.innerHTML;
    } else own?.remove();
    const input = field.querySelector('input[type="hidden"]');
    if (input) input.value = o.dataset.value ?? "";
    // In place of onChange; it stays on the field, so page-wide change listeners never see it
    if (changed) field.dispatchEvent(new CustomEvent("change", { detail: { value: o.dataset.value, label } }));
  };
  const pick = (i) => {
    if (!enabled(i)) return;
    choose(i);
    hide();
  };
  // A pick by key: woodnote hears only presses, so the key plays what a press on the option would
  const pickByKey = (i) => {
    if (!enabled(i)) return;
    const cue = cueOf(options[i]);
    if (cue) play(cue.name, { step: cue.step });
    pick(i);
  };

  // Typing letters jumps to the next option that starts with them, like a native select
  const typeahead = (key) => {
    const now = Date.now();
    typed.text = now - typed.at > 700 ? key : typed.text + key;
    typed.at = now;
    const q = typed.text.toLowerCase();
    const start = open ? active : chosenAt();
    const order = [...options.keys()].map((k) => (k + start + (q.length === 1 ? 1 : 0) + options.length) % options.length);
    const label = (i) => (options[i].querySelector(".ui-sel__option-label")?.textContent ?? "").toLowerCase();
    const hit = order.find((i) => enabled(i) && label(i).startsWith(q));
    if (hit === undefined) return;
    if (open) setActive(hit);
    else pickByKey(hit);
  };

  trigger.addEventListener("click", () => (open ? hide() : show()));
  trigger.addEventListener("keydown", (e) => {
    if (trigger.disabled) return;
    if (!open) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        // The key stops the click, so woodnote hears nothing: the opening is played here
        if (show()) play("expand");
      } else if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) typeahead(e.key);
      return;
    }
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setActive(step(active, 1));
        break;
      case "ArrowUp":
        e.preventDefault();
        setActive(step(active, -1));
        break;
      case "Home":
      case "PageUp":
        e.preventDefault();
        setActive(first());
        break;
      case "End":
      case "PageDown":
        e.preventDefault();
        setActive(last());
        break;
      case "Enter":
      case " ":
        e.preventDefault();
        if (e.key === " " && Date.now() - typed.at < 700) typeahead(" ");
        else pickByKey(active);
        break;
      case "Escape":
        e.preventDefault();
        hide();
        play("collapse");
        break;
      case "Tab":
        hide(false);
        play("collapse");
        break;
      default:
        if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) typeahead(e.key);
    }
  });

  list.addEventListener("pointerleave", () => setActive(-1));
  options.forEach((o, i) => {
    o.addEventListener("pointermove", () => enabled(i) && i !== active && setActive(i));
    // The focus stays on the field
    o.addEventListener("pointerdown", (e) => e.preventDefault());
    o.addEventListener("click", () => pick(i));
  });
}

/** What woodnote's attachSounds plays for a press on an option: select on its place, or tap if it is already chosen */
function cueOf(el) {
  if (el.closest("[data-sound='custom'], [data-sound='none']") || el.matches("[aria-disabled='true']")) return null;
  const named = el.getAttribute("data-sound");
  if (named) return { name: named, step: Number(el.getAttribute("data-sound-step")) || 0 };
  if (el.getAttribute("aria-selected") === "true") return { name: "tap" };
  const group = el.closest("[role='listbox']") ?? el.parentElement;
  return { name: "select", step: Math.max(0, [...group.querySelectorAll("[role='option']")].indexOf(el)) };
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
