// rating, from affectUI (MIT, © 2026 Florian Höller), ported to plain HTML.
// Stars or thumbs as a radio group: one tab stop, the arrows move and choose, pressing the chosen one
// again (or Delete) clears it. woodnote hears the stars as radios, so each plays `select` on its place.

export function initRating(root = document, play = () => {}) {
  for (const group of within(root, ".ui-rtg")) {
    if (group.hasAttribute("data-rtg-bound") || group.hasAttribute("data-readonly")) continue;
    group.setAttribute("data-rtg-bound", "");
    if (group.classList.contains("ui-rtg--thumbs")) bindThumbs(group, play);
    else bindStars(group, play);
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

/*
 * A second press on the chosen one clears it, so it should sound like clearing. It is marked a moment
 * after each change: woodnote reads the newly chosen radio right after an arrow key, and it should
 * hear that one as chosen, not as cleared.
 */
function markClear(items, chosen, allowClear) {
  for (const item of items) item.removeAttribute("data-sound");
  if (!allowClear || !chosen) return 0;
  return window.setTimeout(() => chosen.isConnected && chosen.setAttribute("data-sound", "deselect"));
}

/* ---------- Stars ---------- */

function bindStars(group, play) {
  const stars = [...group.querySelectorAll(".ui-rtg__star")];
  const max = stars.length;
  if (!max) return;
  const allowClear = group.dataset.allowClear !== "false";
  const hidden = group.querySelector('input[type="hidden"]');
  const at = stars.findIndex((s) => s.getAttribute("aria-checked") === "true");
  let chosen = at < 0 ? null : at + 1;
  let hover = null;
  let burst = { upTo: 0, n: 0 };
  // Each glyph's React key: a new one starts its pop over
  const keys = stars.map(() => "rest");
  let marking = 0;

  const fillSvg = (glyph) => glyph.querySelector(".ui-rtg__fill");

  const render = () => {
    const shown = hover ?? chosen ?? 0;
    stars.forEach((star, n) => {
      const i = n + 1;
      star.setAttribute("aria-checked", String(chosen === i));
      star.tabIndex = i === (chosen ?? 1) ? 0 : -1;
      toggle(star, "data-hover", hover === i);
      const pop = burst.n > 0 && i <= burst.upTo && i <= (chosen ?? 0);
      const key = pop ? `pop-${burst.n}` : "rest";
      let glyph = star.querySelector(".ui-rtg__glyph");
      if (key !== keys[n]) {
        // A fresh element, so the pop plays again from the start
        const fresh = glyph.cloneNode(true);
        glyph.replaceWith(fresh);
        glyph = fresh;
        keys[n] = key;
      }
      const fill = i <= shown ? 1 : 0;
      glyph.style.setProperty("--ui-rtg-f", String(fill));
      glyph.style.animationDelay = `${(i - 1) * 40}ms`;
      toggle(glyph, "data-pop", pop);
      toggle(glyph, "data-preview", hover != null);
      // The filled star is a second copy on top, there only while the star is filled
      const top = fillSvg(glyph);
      if (fill > 0 && !top) {
        const copy = glyph.querySelector(".ui-rtg__empty").cloneNode(true);
        copy.setAttribute("class", "ui-rtg__fill");
        glyph.append(copy);
      } else if (fill === 0 && top) top.remove();
    });
    if (hidden) hidden.value = chosen ?? "";
  };

  const choose = (i) => {
    chosen = i;
    if (i != null) burst = { upTo: i, n: burst.n + 1 };
    render();
    window.clearTimeout(marking);
    marking = markClear(stars, chosen ? stars[chosen - 1] : null, allowClear);
  };

  group.addEventListener("pointerleave", () => {
    if (hover == null) return;
    hover = null;
    render();
  });

  stars.forEach((star, n) => {
    const i = n + 1;
    star.addEventListener("pointerenter", (e) => {
      if (e.pointerType !== "mouse" || star.disabled) return;
      hover = i;
      render();
    });
    star.addEventListener("click", () => choose(chosen === i && allowClear ? null : i));
    star.addEventListener("keydown", (e) => {
      if ((e.key === "Delete" || e.key === "Backspace") && allowClear) {
        e.preventDefault();
        // No press behind it, so the clearing note is played here
        if (chosen != null && !e.repeat) play("deselect");
        choose(null);
        return;
      }
      const back = getComputedStyle(star).direction === "rtl";
      const now = chosen ?? 0;
      const to =
        e.key === "Home"
          ? 1
          : e.key === "End"
            ? max
            : e.key === "ArrowUp" || e.key === (back ? "ArrowLeft" : "ArrowRight")
              ? now + 1
              : e.key === "ArrowDown" || e.key === (back ? "ArrowRight" : "ArrowLeft")
                ? now - 1
                : null;
      if (to == null) return;
      e.preventDefault();
      const next = Math.min(max, Math.max(1, to));
      hover = null;
      choose(next);
      stars[next - 1]?.focus();
    });
  });

  render();
  marking = markClear(stars, chosen ? stars[chosen - 1] : null, allowClear);
}

/* ---------- Thumbs ---------- */

function bindThumbs(group, play) {
  const [up, down] = group.querySelectorAll(".ui-rtg__thumb");
  if (!up || !down) return;
  const buttons = { up, down };
  const allowClear = group.dataset.allowClear !== "false";
  const hidden = group.querySelector('input[type="hidden"]');
  let chosen = up.getAttribute("aria-checked") === "true" ? "up" : down.getAttribute("aria-checked") === "true" ? "down" : null;
  let burst = 0;
  const keys = { up: "rest", down: "rest" };
  let marking = 0;

  const render = () => {
    for (const k of ["up", "down"]) {
      const btn = buttons[k];
      const on = chosen === k;
      btn.setAttribute("aria-checked", String(on));
      btn.tabIndex = k === (chosen ?? "up") ? 0 : -1;
      toggle(btn, "data-on", on);
      let icon = btn.querySelector(".ui-rtg__icon");
      const key = on ? `pop-${burst}` : "rest";
      if (key !== keys[k]) {
        const fresh = icon.cloneNode(true);
        icon.replaceWith(fresh);
        icon = fresh;
        keys[k] = key;
      }
      for (const path of icon.querySelectorAll("path")) path.setAttribute("fill", on ? "currentColor" : "none");
      toggle(icon, "data-pop", on && burst > 0);
    }
    if (hidden) hidden.value = chosen ?? "";
  };

  const choose = (v) => {
    chosen = v;
    if (v) burst += 1;
    render();
    window.clearTimeout(marking);
    marking = markClear([up, down], chosen ? buttons[chosen] : null, allowClear);
  };

  for (const k of ["up", "down"]) {
    const btn = buttons[k];
    btn.addEventListener("click", () => choose(chosen === k && allowClear ? null : k));
    btn.addEventListener("keydown", (e) => {
      if ((e.key === "Delete" || e.key === "Backspace") && allowClear) {
        e.preventDefault();
        if (chosen != null && !e.repeat) play("deselect");
        choose(null);
        return;
      }
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) return;
      e.preventDefault();
      const other = e.key === "Home" ? "up" : e.key === "End" ? "down" : k === "up" ? "down" : "up";
      choose(other);
      buttons[other].focus();
    });
  }

  render();
  marking = markClear([up, down], chosen ? buttons[chosen] : null, allowClear);
}
