import "./dom.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { createElement as h, act, useRef } from "react";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { useSoundEnabled, useSoundCues } from "../dist/react.js";
import { setSoundEnabled } from "../dist/index.js";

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
