// tag-input, from affectUI (MIT, © 2026 Florian Höller), ported to plain HTML.
// Several values in one field, as chips: Enter, comma or Tab adds what you typed, a pasted list becomes many
// chips at once, a value that doesn't pass the check stays in the field with a message, and a duplicate flashes
// the chip it repeats. Backspace on an empty field marks the last chip, a second Backspace takes it out.
// Options on .ui-tag: data-max, data-split-space, data-avatar, data-placeholder, data-validate="email",
// data-normalize="lower".

const CHECKS = {
  email: (t) => (/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]{2,}$/.test(t) ? true : `${t} isn't an email address.`),
};

export function initTagInput(root = document, play = () => {}) {
  for (const field of within(root, ".ui-tag")) {
    if (field.hasAttribute("data-tag-bound")) continue;
    field.setAttribute("data-tag-bound", "");
    bind(field, play);
  }
}

function within(root, selector) {
  const found = [...root.querySelectorAll(selector)];
  if (root.matches?.(selector)) found.unshift(root);
  return found;
}

function toggle(el, name, on) {
  if (on) el.setAttribute(name, "");
  else el.removeAttribute(name);
}

let uid = 0;

function bind(field, play) {
  const box = field.querySelector(".ui-tag__box");
  const input = field.querySelector(".ui-tag__input");
  if (!box || !input) return;
  const live = field.querySelector(".ui-tag__sr");
  const max = field.dataset.max ? Number(field.dataset.max) : null;
  const splitOnSpace = field.hasAttribute("data-split-space");
  const avatar = field.hasAttribute("data-avatar");
  const validate = CHECKS[field.dataset.validate] ?? null;
  const lower = field.dataset.normalize === "lower";
  const normalize = (t) => (lower ? t.trim().toLowerCase() : t.trim());
  const disabled = field.hasAttribute("data-disabled");
  const placeholder = field.dataset.placeholder ?? "Add…";
  const split = splitOnSpace ? /[\s,;]+/ : /[,;\n]+/;
  const joiner = splitOnSpace ? " " : ", ";
  const name = field.dataset.name;

  const firstMessage = field.querySelector(".ui-tag__message");
  const hint = firstMessage?.textContent.trim() || "";
  // Which message is up, as React keys it: a new kind is a new element, so it slides in again
  let messageKind = firstMessage ? "hint" : null;
  const messageId = firstMessage?.id || `ui-tag-${++uid}-message`;
  if (live && !live.id) live.id = `ui-tag-${++uid}-live`;

  // Chips by their text, as React keys them: a chip that stays keeps its element
  const chipFor = new Map();
  for (const chip of box.querySelectorAll(".ui-tag__chip")) {
    const t = chip.querySelector(".ui-tag__text")?.textContent ?? "";
    chipFor.set(t, chip);
  }
  let tags = [...chipFor.keys()];
  let draft = input.value;
  let problem = "";
  let armed = false;
  let flash = null;
  let said = "";

  const makeChip = (t) => {
    const chip = document.createElement("span");
    chip.className = "ui-tag__chip";
    chip.tabIndex = -1;
    chip.title = t;
    if (avatar) {
      const a = document.createElement("span");
      a.className = "ui-tag__avatar";
      a.setAttribute("aria-hidden", "true");
      a.textContent = (Array.from(t)[0] ?? "").toUpperCase();
      chip.append(a);
    }
    const text = document.createElement("span");
    text.className = "ui-tag__text";
    text.textContent = t;
    chip.append(text);
    if (!disabled) {
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "ui-tag__remove";
      remove.tabIndex = -1;
      remove.setAttribute("aria-label", `Remove ${t}`);
      // woodnote plays `delete` as it's pressed
      remove.dataset.sound = "delete";
      remove.innerHTML = '<svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M3 3l6 6M9 3l-6 6"></path></svg>';
      chip.append(remove);
    }
    return chip;
  };

  const showMessage = (text, isError) => {
    let foot = field.querySelector(".ui-tag__foot");
    let p = field.querySelector(".ui-tag__message");
    const kind = isError ? "error" : "hint";
    if (!text) {
      p?.remove();
      messageKind = null;
      if (foot && !foot.children.length) foot.remove();
      return;
    }
    if (!foot) {
      foot = document.createElement("div");
      foot.className = "ui-tag__foot";
      const sr = field.querySelector(".ui-tag__sr");
      if (sr) sr.before(foot);
      else field.append(foot);
    }
    if (!p || messageKind !== kind) {
      const fresh = document.createElement("p");
      fresh.className = "ui-tag__message";
      fresh.id = messageId;
      if (p) p.replaceWith(fresh);
      else foot.prepend(fresh);
      p = fresh;
      messageKind = kind;
    }
    if (isError) p.setAttribute("aria-live", "polite");
    else p.removeAttribute("aria-live");
    p.textContent = text;
  };

  const render = () => {
    const full = max != null && tags.length >= max;
    const invalid = Boolean(problem);
    // Chips: drop the ones that went, add the new ones in place
    for (const [t, chip] of chipFor) {
      if (!tags.includes(t)) {
        chip.remove();
        chipFor.delete(t);
      }
    }
    tags.forEach((t, i) => {
      let chip = chipFor.get(t);
      if (!chip) {
        chip = makeChip(t);
        chipFor.set(t, chip);
      }
      const at = box.children[i];
      if (at !== chip) box.insertBefore(chip, at ?? input);
      toggle(chip, "data-armed", armed && i === tags.length - 1);
      if (flash?.tag === t) chip.dataset.flash = String(flash.n);
      else chip.removeAttribute("data-flash");
    });

    if (input.value !== draft) input.value = draft;
    input.placeholder = full ? "" : tags.length ? "Add more…" : placeholder;
    input.disabled = disabled || full;
    toggle(field, "data-invalid", invalid);
    if (invalid) input.setAttribute("aria-invalid", "true");
    else input.removeAttribute("aria-invalid");

    const message = problem || hint;
    showMessage(message, invalid);
    input.setAttribute("aria-describedby", [message ? messageId : null, live?.id].filter(Boolean).join(" "));

    const count = field.querySelector(".ui-tag__count");
    if (count && max != null) {
      count.textContent = `${tags.length}/${max}`;
      toggle(count, "data-full", full);
    }
    if (live) live.textContent = said;
    if (name) {
      for (const old of field.querySelectorAll(`input[type="hidden"][name="${CSS.escape(name)}"]`)) old.remove();
      for (const t of tags) {
        const h = document.createElement("input");
        h.type = "hidden";
        h.name = name;
        h.value = t;
        field.append(h);
      }
    }
  };

  const changed = () => field.dispatchEvent(new CustomEvent("tagschange", { detail: [...tags], bubbles: true }));

  /**
   * Adds every good value in the text; whatever doesn't pass stays in the field with a message, ahead of `rest`.
   * Says how it went: "added", "missed" (a duplicate, a failed check, the limit) or "empty".
   */
  const commit = (text, rest = "") => {
    const parts = text.split(split).map(normalize).filter(Boolean);
    if (!parts.length) {
      draft = rest;
      render();
      return "empty";
    }
    const added = [];
    const left = [];
    let why = "";
    for (const p of parts) {
      const check = validate ? validate(p) : true;
      if (check !== true) {
        left.push(p);
        why ||= check;
      } else if (tags.includes(p) || added.includes(p)) {
        flash = { tag: p, n: Date.now() };
      } else if (max != null && tags.length + added.length >= max) {
        left.push(p);
        why ||= `Up to ${max} at a time.`;
      } else added.push(p);
    }
    if (added.length) {
      tags = [...tags, ...added];
      said = added.length === 1 ? `${added[0]} added` : `${added.length} added`;
    }
    draft = [left.join(joiner), rest].filter(Boolean).join(joiner);
    problem = why;
    render();
    if (added.length) changed();
    return added.length ? "added" : "missed";
  };

  // A chip that lands sounds `added`; nothing to add, a repeat or a failed check is a dull key
  const hear = (result) => play(result === "added" ? "added" : "key-miss");

  const remove = (tag, focusInput = true) => {
    tags = tags.filter((t) => t !== tag);
    said = `${tag} removed`;
    render();
    changed();
    if (focusInput) input.focus();
  };

  const chips = () => [...box.querySelectorAll(".ui-tag__chip")];

  input.addEventListener("keydown", (e) => {
    if (e.isComposing) return;
    const sep = e.key === "," || e.key === ";" || (splitOnSpace && e.key === " ");
    if ((e.key === "Enter" || e.key === "Tab" || sep) && draft.trim()) {
      e.preventDefault();
      hear(commit(draft));
      return;
    }
    if (sep) {
      e.preventDefault();
      if (!e.repeat) play("key-miss");
      return;
    }
    if (e.key === "Enter" && !e.repeat) play("key-miss");
    if (e.key === "Backspace" && !draft && tags.length) {
      // First press marks the last chip, the second takes it out
      e.preventDefault();
      if (armed) {
        armed = false;
        play("delete");
        remove(tags[tags.length - 1]);
      } else {
        armed = true;
        render();
      }
      return;
    }
    if (e.key === "ArrowLeft" && input.selectionStart === 0 && tags.length) {
      e.preventDefault();
      chips().at(-1)?.focus();
      return;
    }
    let dirty = armed;
    if (e.key === "Escape" && draft) {
      e.preventDefault();
      draft = "";
      problem = "";
      dirty = true;
    }
    armed = false;
    if (dirty) render();
  });

  input.addEventListener("input", () => {
    const v = input.value;
    armed = false;
    if (problem) problem = "";
    // A separator typed anywhere – also by phone keyboards that don't report the key – turns what's before it into chips
    const parts = v.split(split);
    if (parts.length > 1) hear(commit(parts.slice(0, -1).join(","), parts[parts.length - 1]));
    else {
      draft = v;
      render();
    }
  });

  input.addEventListener("paste", (e) => {
    const text = e.clipboardData?.getData("text") ?? "";
    if (!split.test(text.trim())) return;
    e.preventDefault();
    hear(commit(draft + (draft ? (splitOnSpace ? " " : ",") : "") + text));
  });

  // Leaving the field keeps what was typed, quietly: the press that moved focus makes its own sound
  input.addEventListener("blur", () => {
    armed = false;
    if (draft.trim()) commit(draft);
    else render();
  });

  // A click on the box's empty space puts the caret in the field
  box.addEventListener("pointerdown", (e) => {
    if (e.target === box) {
      e.preventDefault();
      input.focus();
    }
    // The × keeps focus where it is
    if (e.target.closest?.(".ui-tag__remove")) e.preventDefault();
  });

  box.addEventListener("click", (e) => {
    const x = e.target.closest?.(".ui-tag__remove");
    if (!x) return;
    const chip = x.closest(".ui-tag__chip");
    const t = chip?.querySelector(".ui-tag__text")?.textContent;
    if (t != null) remove(t);
  });

  box.addEventListener("keydown", (e) => {
    const chip = e.target;
    if (!chip.classList?.contains("ui-tag__chip")) return;
    const list = chips();
    const i = list.indexOf(chip);
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      list[Math.max(0, i - 1)]?.focus();
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      if (i + 1 < list.length) list[i + 1].focus();
      else input.focus();
    } else if (e.key === "Backspace" || e.key === "Delete") {
      e.preventDefault();
      const next = list[i + 1] ?? null;
      play("delete");
      remove(tags[i], false);
      // Focus moves on to the next chip, or back to the field
      window.setTimeout(() => (next && next.isConnected ? next.focus() : input.focus()));
    }
  });

  box.addEventListener("animationend", (e) => {
    if (e.animationName !== "ui-tag-flash") return;
    flash = null;
    render();
  });

  render();
}
