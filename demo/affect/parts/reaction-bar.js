// reaction-bar, from affectUI (MIT, © 2026 Florian Höller), ported to plain HTML.
// Like, comment, repost and share in one pill. Tapping an action colors its icon with a small pop, and its
// count rolls in digit by digit while the pill glides to its new width. Each button carries its count in
// data-count. The bar has data-sound="custom": adding a reaction plays `like`, taking yours back `deselect`.

const labels = {
  like: ["Like", "likes"],
  comment: ["Comment", "comments"],
  repost: ["Repost", "reposts"],
  share: ["Share", "shares"],
};

/** 1234 → "1.2K", like social apps – rounded so 999,950 reads "1M", not "1000K" */
const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const exact = new Intl.NumberFormat("en");
const short = (n) => (n >= 10_000 && n < 1_000_000 ? compact.format(Math.round(n / 1000) * 1000) : compact.format(n));
/** Counts are whole, never negative – NaN, Infinity and the like count as 0 */
const clean = (n) => (typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);

export function initReactionBar(root = document, play = () => {}) {
  for (const bar of within(root, ".ui-rb")) {
    if (bar.hasAttribute("data-rb-bound")) continue;
    bar.setAttribute("data-rb-bound", "");
    for (const btn of bar.querySelectorAll(".ui-rb__btn")) bindButton(btn, play);
  }
}

function within(root, selector) {
  const found = [...root.querySelectorAll(selector)];
  if (root.matches?.(selector)) found.unshift(root);
  return found;
}

function bindButton(btn, play) {
  const key = btn.dataset.kind;
  if (!labels[key]) return;
  const [verb, noun] = labels[key];
  const outer = btn.querySelector(".ui-rb__count");
  const inner = btn.querySelector(".ui-rb__digits");
  let icon = btn.querySelector(".ui-rb__icon");
  let count = clean(Number(btn.dataset.count));
  let active = btn.getAttribute("aria-pressed") === "true";
  let shownText = null;
  let first = true;
  // Each digit is keyed by its place from the right and its value, as in React: one that stays put keeps its
  // element, a changed one is new and rolls in
  const digits = new Map();
  if (inner) {
    const now = [...inner.querySelectorAll(".ui-rb__digit")];
    now.forEach((d, i) => digits.set(`${now.length - i}-${d.textContent}`, d));
  }

  const drawCount = () => {
    if (!outer || !inner) return;
    const text = count > 0 ? short(count) : "";
    if (text === shownText) return;
    shownText = text;
    const want = text.split("").map((d, i) => {
      const k = `${text.length - i}-${d}`;
      let el = digits.get(k);
      if (!el) {
        el = document.createElement("span");
        el.className = "ui-rb__digit";
        el.textContent = d;
      }
      return [k, el];
    });
    const keep = new Set(want.map(([, el]) => el));
    for (const [k, el] of digits) {
      if (!keep.has(el)) {
        el.remove();
        digits.delete(k);
      }
    }
    // Only new digits are inserted, so the ones that stay aren't moved (moving one would replay its roll)
    want.forEach(([k, el], i) => {
      digits.set(k, el);
      if (inner.children[i] !== el) inner.insertBefore(el, inner.children[i] ?? null);
    });
    // The count glides to its new width
    outer.style.width = `${inner.offsetWidth}px`;
    if (first) {
      first = false;
      requestAnimationFrame(() => outer.setAttribute("data-smooth", ""));
    }
  };

  const draw = () => {
    btn.setAttribute("aria-pressed", String(active));
    btn.setAttribute("aria-label", `${verb}${count ? `, ${exact.format(count)} ${count === 1 ? noun.slice(0, -1) : noun}` : ""}`);
    if (count >= 1000) btn.title = `${exact.format(count)} ${noun}`;
    else btn.removeAttribute("title");
    btn.dataset.count = String(count);
    drawCount();
  };

  btn.addEventListener("click", () => {
    const was = active;
    active = !was;
    count = Math.max(0, count + (was ? -1 : 1));
    play(active ? "like" : "deselect", active ? undefined : { step: 2 });
    // A fresh icon restarts the pop on every tap
    const fresh = icon.cloneNode(true);
    fresh.setAttribute("data-pop", "");
    icon.replaceWith(fresh);
    icon = fresh;
    draw();
    btn.dispatchEvent(new CustomEvent("react", { detail: { key, active, count }, bubbles: true }));
  });

  draw();
}
