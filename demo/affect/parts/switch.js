// Switch, from affectUI (MIT, © 2026 Florian Höller), ported to plain HTML.
// It is a real checkbox, so the browser already does the toggling, the keyboard and the focus ring.
// What React added was the ids that tie the label and the second line to the input.

let next = 0;

export function initSwitch(root, play) {
  for (const sw of root.querySelectorAll(".ui-sw:not([data-sw-bound])")) {
    sw.setAttribute("data-sw-bound", "");
    const input = sw.querySelector(".ui-sw__input");
    if (!input) continue;
    const id = `ui-sw-${++next}`;
    if (!input.id) input.id = `${id}-input`;
    sw.querySelector(".ui-sw__row")?.setAttribute("for", input.id);
    const desc = sw.querySelector(".ui-sw__desc");
    if (desc) {
      if (!desc.id) desc.id = `${id}-desc`;
      const ids = (input.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean);
      if (!ids.includes(desc.id)) input.setAttribute("aria-describedby", [...ids, desc.id].join(" "));
    }
    sw.toggleAttribute("data-disabled", input.disabled);
  }
}
