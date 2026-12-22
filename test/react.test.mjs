import "./dom.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { createElement as h, act, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { SoundToggle, useSoundEnabled, useSoundCues, useSoundCuesRef } from "../dist/react.js";
import { configureSound, cueFor, setSoundEnabled } from "../dist/index.js";

function Toggle() {
  const ref = useRef(null);
  useSoundCues(ref);
  const [on, toggle] = useSoundEnabled();
  return h("div", { ref }, h("button", { onClick: toggle }, on ? "Sound on" : "Sound off"));
}

test("useSoundEnabled shows the setting and its toggle changes it", async () => {
  localStorage.clear();
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(h(Toggle)));
  const button = container.querySelector("button");
  assert.equal(button.textContent, "Sound on");

  await act(async () => button.click());
  assert.equal(button.textContent, "Sound off");
  assert.equal(localStorage.getItem("woodnote"), "off");

  // A change made outside React reaches the component too.
  await act(async () => setSoundEnabled(true));
  assert.equal(button.textContent, "Sound on");

  await act(async () => root.unmount());
});

test("on the server, sounds render as on", () => {
  assert.match(renderToString(h(Toggle)), /Sound on/);
});

/** Renders `element` into a fresh container; returns it and a function that unmounts it. */
async function mountReact(element) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(element));
  return [container, () => act(async () => root.unmount())];
}

test("SoundToggle is a labelled switch that turns sound off and on", async () => {
  localStorage.clear();
  setSoundEnabled(true);
  const seen = [];
  const [container, unmount] = await mountReact(h(SoundToggle, { className: "mine", onChange: (on) => seen.push(on) }));
  const button = container.querySelector("button");
  assert.equal(button.getAttribute("role"), "switch");
  assert.equal(button.getAttribute("type"), "button");
  assert.equal(button.getAttribute("aria-checked"), "true");
  assert.equal(button.className, "mine");
  assert.equal(button.textContent.trim(), "Sound");
  assert.equal(button.querySelector("svg").getAttribute("aria-hidden"), "true");

  await act(async () => button.click());
  assert.equal(button.getAttribute("aria-checked"), "false");
  assert.equal(localStorage.getItem("woodnote"), "off");
  await act(async () => button.click());
  assert.equal(button.getAttribute("aria-checked"), "true");
  assert.deepEqual(seen, [false, true]);

  // Changed elsewhere, it follows.
  await act(async () => setSoundEnabled(false));
  assert.equal(button.getAttribute("aria-checked"), "false");
  await unmount();
});

test("SoundToggle is heard once: attachSounds leaves it to its own sound", async () => {
  const [container, unmount] = await mountReact(h(SoundToggle));
  assert.equal(cueFor(container.querySelector("button")), null);
  await unmount();
});

test("SoundToggle can be only an icon, or show content of your own", async () => {
  setSoundEnabled(true);
  const [iconOnly, unmountIcon] = await mountReact(h(SoundToggle, { iconOnly: true, label: "Interface sounds" }));
  const button = iconOnly.querySelector("button");
  assert.equal(button.getAttribute("aria-label"), "Interface sounds");
  assert.equal(button.textContent, "");
  await unmountIcon();

  const [own, unmountOwn] = await mountReact(h(SoundToggle, null, (on) => (on ? "Mute" : "Unmute")));
  const custom = own.querySelector("button");
  assert.equal(custom.textContent, "Mute");
  await act(async () => custom.click());
  assert.equal(custom.textContent, "Unmute");
  await unmountOwn();
});

test("SoundToggle passes its ref on, and preventDefault in onClick keeps the setting", async () => {
  setSoundEnabled(true);
  let el = null;
  const [container, unmount] = await mountReact(
    h(SoundToggle, { ref: (node) => (el = node), onClick: (event) => event.preventDefault() })
  );
  const button = container.querySelector("button");
  assert.equal(el, button);
  await act(async () => button.click());
  assert.equal(button.getAttribute("aria-checked"), "true");
  await unmount();
});

test("the React entry is marked as client code, so a server component can use it", async () => {
  const { readFile } = await import("node:fs/promises");
  const built = await readFile(new URL("../dist/react.js", import.meta.url), "utf8");
  // A directive counts only as the first statement; TypeScript drops one that follows a comment.
  assert.match(built, /^"use client";/);
});

test("on the server, SoundToggle renders as on", () => {
  const html = renderToString(h(SoundToggle));
  assert.match(html, /role="switch"/);
  assert.match(html, /aria-checked="true"/);
});

test("with defaultOn false, the server renders sounds as off", () => {
  configureSound({ defaultOn: false });
  try {
    assert.match(renderToString(h(Toggle)), /Sound off/);
    assert.match(renderToString(h(SoundToggle)), /aria-checked="false"/);
  } finally {
    configureSound({ defaultOn: true });
  }
});

/** How many press listeners attachSounds has on each element: two while it listens there, none after. */
const listening = new Map();
for (const [method, change] of [["addEventListener", 1], ["removeEventListener", -1]]) {
  const original = window.EventTarget.prototype[method];
  window.EventTarget.prototype[method] = function (type, listener, options) {
    if (type === "pointerdown" && options?.capture) listening.set(this, (listening.get(this) ?? 0) + change);
    return original.call(this, type, listener, options);
  };
}
const listenersOn = (selector) => listening.get(document.querySelector(selector)) ?? 0;

test("useSoundCues(ref) listens inside an element that appears after the first render, until it goes", async () => {
  let setOpen;
  function Panel() {
    const ref = useRef(null);
    const [open, set] = useState(false);
    setOpen = set;
    useSoundCues(ref);
    return open ? h("section", { ref, id: "panel" }, h("button", null, "Press")) : null;
  }
  const page = listening.get(document) ?? 0;
  const [, unmount] = await mountReact(h(Panel));
  assert.equal(listening.get(document) ?? 0, page, "it listened to the whole page while the element was missing");
  await act(async () => setOpen(true));
  assert.equal(listenersOn("#panel"), 2);
  const panel = document.querySelector("#panel");
  await act(async () => setOpen(false));
  assert.equal(listening.get(panel), 0);
  await unmount();
});

test("useSoundCuesRef listens inside its element however it comes and goes", async () => {
  let setOpen;
  function Inner({ cues }) {
    const [open, set] = useState(false);
    setOpen = set;
    return open ? h("aside", { ref: cues, id: "aside" }) : null;
  }
  function Outer() {
    return h(Inner, { cues: useSoundCuesRef() });
  }
  const [, unmount] = await mountReact(h(Outer));
  await act(async () => setOpen(true));
  const aside = document.querySelector("#aside");
  assert.equal(listening.get(aside), 2);
  await act(async () => setOpen(false));
  assert.equal(listening.get(aside), 0);
  await unmount();
});
