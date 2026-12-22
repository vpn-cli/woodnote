// Icon Button, from affectUI (MIT, © 2026 Florian Höller), ported to plain HTML.

const CHECK =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" focusable="false">' +
  '<path d="M5 12.5l4.5 4.5L19 7.5"></path></svg>';

export function initIconButton(root, play) {
  for (const btn of root.querySelectorAll(".ui-icb:not([data-icb-bound])")) {
    btn.setAttribute("data-icb-bound", "");
    // The label doubles as the tooltip, unless the markup already set one (title="" leaves it out)
    const label = btn.getAttribute("aria-label");
    if (label && !btn.hasAttribute("title")) btn.title = label;

    // A toggle: aria-pressed flips and the button stays looking pressed while it is true
    if (btn.hasAttribute("aria-pressed")) {
      btn.addEventListener("click", () => {
        btn.setAttribute("aria-pressed", String(btn.getAttribute("aria-pressed") !== "true"));
      });
    }

    // data-copy: copies its text (or the page address) and shows a check for a moment
    if (btn.hasAttribute("data-copy")) {
      const glyph = btn.querySelector(".ui-icb__icon");
      const icon = glyph.innerHTML;
      let timer = 0;
      btn.addEventListener("click", () => {
        navigator.clipboard?.writeText(btn.dataset.copy || location.href).catch(() => {});
        glyph.innerHTML = CHECK;
        clearTimeout(timer);
        timer = setTimeout(() => (glyph.innerHTML = icon), 1200);
      });
    }
  }
}
