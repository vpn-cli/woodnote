// Toggle Group, from affectUI (MIT, © 2026 Florian Höller), ported to plain HTML.
// data-type="single" on .ui-tgl: at most one item is on, and pressing it again turns it off.
// Otherwise any number can be on. One tab stop for the group; arrow keys move between the items.

export function initToggleGroup(root, play) {
  for (const group of root.querySelectorAll(".ui-tgl:not([data-tgl-bound])")) {
    group.setAttribute("data-tgl-bound", "");
    bind(group);
  }
}

function bind(group) {
  const single = group.dataset.type === "single";
  const items = Array.from(group.querySelectorAll(":scope > .ui-tgl__item"));
  const off = () => group.hasAttribute("data-disabled");
  const isOn = (b) => b.getAttribute("aria-pressed") === "true";
  let focused = null;

  /** One tab stop: the item last focused, else the first one that's on, else the first one */
  const roving = () => {
    const enabled = items.filter((b) => !b.disabled && !off());
    const stop = (enabled.includes(focused) && focused) || enabled.find(isOn) || enabled[0];
    items.forEach((b) => (b.tabIndex = b === stop ? 0 : -1));
  };

  items.forEach((item) => {
    item.addEventListener("focus", () => {
      focused = item;
      roving();
    });
    item.addEventListener("click", () => {
      if (item.disabled || off()) return;
      const pressed = isOn(item);
      // Single: this one flips and every other one goes off
      for (const b of items) {
        if (b === item) b.setAttribute("aria-pressed", String(!pressed));
        else if (single) b.setAttribute("aria-pressed", "false");
      }
      roving();
    });
  });

  group.addEventListener("keydown", (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const buttons = items.filter((b) => !b.disabled);
    const at = buttons.indexOf(document.activeElement);
    if (!buttons.length || at < 0) return;
    // In right-to-left pages the left arrow goes on to the next item
    const rtl = getComputedStyle(group).direction === "rtl";
    const fwd = rtl ? "ArrowLeft" : "ArrowRight";
    const back = rtl ? "ArrowRight" : "ArrowLeft";
    let to = -1;
    if (e.key === fwd || e.key === "ArrowDown") to = (at + 1) % buttons.length;
    else if (e.key === back || e.key === "ArrowUp") to = (at - 1 + buttons.length) % buttons.length;
    else if (e.key === "Home") to = 0;
    else if (e.key === "End") to = buttons.length - 1;
    if (to < 0) return;
    e.preventDefault();
    buttons[to].focus();
  });

  roving();
}
