import "./dom.mjs";
import { mount } from "./dom.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { bindSoundToggle, cueFor, setSoundEnabled } from "../dist/index.js";

test("bindSoundToggle turns a button into the sound switch", () => {
  localStorage.clear();
  setSoundEnabled(true);
  const button = mount("<button>Sound</button>", "button");
  const seen = [];
  const unbind = bindSoundToggle(button, { onChange: (on) => seen.push(on) });

  assert.equal(button.getAttribute("role"), "switch");
  assert.equal(button.getAttribute("type"), "button");
  assert.equal(button.getAttribute("aria-checked"), "true");
  assert.equal(cueFor(button), null, "attachSounds would play it too");

  button.click();
  assert.equal(button.getAttribute("aria-checked"), "false");
  assert.equal(localStorage.getItem("woodnote"), "off");
  assert.deepEqual(seen, [false]);

  // Changed elsewhere, it follows.
  setSoundEnabled(true);
  assert.equal(button.getAttribute("aria-checked"), "true");

  unbind();
  button.click();
  setSoundEnabled(false);
  assert.equal(button.getAttribute("aria-checked"), "true", "still bound after unbinding");
  assert.deepEqual(seen, [false]);
});

test("bindSoundToggle keeps a type the button already has", () => {
  const button = mount("<button type='submit'>Sound</button>", "button");
  bindSoundToggle(button)();
  assert.equal(button.getAttribute("type"), "submit");
});
