import "./dom.mjs";
import { mount } from "./dom.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { cueFor } from "../dist/index.js";
import { radioStep, slideStep } from "../dist/cues.js";

test("a plain button or link taps", () => {
  assert.deepEqual(cueFor(mount("<button>Go</button>", "button")), { name: "tap" });
  assert.deepEqual(cueFor(mount("<a href='/'>Home</a>", "a")), { name: "tap" });
});

test("data-sound names the sound and data-sound-step its note", () => {
  const el = mount("<button data-sound='copy' data-sound-step='3'>Copy</button>", "button");
  assert.deepEqual(cueFor(el), { name: "copy", step: 3 });
});

test("an unknown data-sound falls back to what the control is", () => {
  assert.deepEqual(cueFor(mount("<button data-sound='nope'>x</button>", "button")), { name: "tap" });
});

test("data-sound='custom' and 'none' silence the control and everything inside it", () => {
  assert.equal(cueFor(mount("<button data-sound='none'>x</button>", "button")), null);
  assert.equal(cueFor(mount("<div data-sound='custom'><button>x</button></div>", "button")), null);
});

test("a disabled control is silent", () => {
  assert.equal(cueFor(mount("<button disabled>x</button>", "button")), null);
  assert.equal(cueFor(mount("<a href='/' aria-disabled='true'>x</a>", "a")), null);
});

test("a summary expands when closed and collapses when open", () => {
  assert.deepEqual(cueFor(mount("<details><summary>More</summary></details>", "summary")), { name: "expand" });
  assert.deepEqual(cueFor(mount("<details open><summary>More</summary></details>", "summary")), {
    name: "collapse",
  });
});

test("aria-expanded picks expand or collapse", () => {
  assert.deepEqual(cueFor(mount("<button aria-expanded='false'>Menu</button>", "button")), { name: "expand" });
  assert.deepEqual(cueFor(mount("<button aria-expanded='true'>Menu</button>", "button")), { name: "collapse" });
});

test("a switch selects when off and deselects when on", () => {
  assert.deepEqual(cueFor(mount("<button role='switch' aria-checked='false'>x</button>", "button")), {
    name: "select",
    step: 2,
  });
  assert.deepEqual(cueFor(mount("<button role='switch' aria-checked='true'>x</button>", "button")), {
    name: "deselect",
    step: 2,
  });
});

test("a checkbox built from a button, and a menu's checkbox item, turn on and off like a switch", () => {
  for (const role of ["checkbox", "menuitemcheckbox"]) {
    const off = mount(`<div role='menu'><button role='${role}' aria-checked='false'>x</button></div>`, "button");
    const on = mount(`<div role='menu'><button role='${role}' aria-checked='true'>x</button></div>`, "button");
    assert.deepEqual(cueFor(off), { name: "select", step: 2 }, role);
    assert.deepEqual(cueFor(on), { name: "deselect", step: 2 }, role);
  }
});

test("a menu's radio items are chosen by place, and plain items and input buttons tap", () => {
  const menu = `<div role='menu'><div role='group'>
    <div role='menuitemradio' aria-checked='true'>Light</div>
    <div role='menuitemradio' aria-checked='false' id='dark'>Dark</div>
  </div><div role='menuitem' id='copy'>Copy</div></div>`;
  assert.deepEqual(cueFor(mount(menu, "#dark")), { name: "select", step: 1 });
  assert.deepEqual(cueFor(mount(menu, "[aria-checked='true']")), { name: "tap" });
  assert.deepEqual(cueFor(mount(menu, "#copy")), { name: "tap" });
  assert.deepEqual(cueFor(mount("<form><input type='submit' value='Send'></form>", "input")), { name: "tap" });
});

test("a tab's note follows its place in the tab list; the current tab only taps", () => {
  const tabs = `<div role='tablist'>
    <button role='tab' aria-selected='true'>A</button>
    <button role='tab' aria-selected='false'>B</button>
    <button role='tab' aria-selected='false' id='c'>C</button>
  </div>`;
  assert.deepEqual(cueFor(mount(tabs, "#c")), { name: "select", step: 2 });
  assert.deepEqual(cueFor(mount(tabs, "[aria-selected='true']")), { name: "tap" });
});

test("pressed buttons side by side act as one choice; a lone one is a switch", () => {
  const group = `<div role='group'>
    <button aria-pressed='true'>S</button>
    <button aria-pressed='false'>M</button>
    <button aria-pressed='false' id='l'>L</button>
  </div>`;
  assert.deepEqual(cueFor(mount(group, "#l")), { name: "select", step: 2 });
  assert.deepEqual(cueFor(mount(group, "[aria-pressed='true']")), { name: "tap" });
  assert.deepEqual(cueFor(mount("<button aria-pressed='true'>Bold</button>", "button")), {
    name: "deselect",
    step: 2,
  });
});

test("a radio button's step is its place among radios with the same name", () => {
  mount(`<form>
    <input type='radio' name='size' value='s'>
    <input type='radio' name='other' value='x'>
    <input type='radio' name='size' value='m'>
    <input type='radio' name='size' value='l' id='l'>
  </form>`);
  assert.equal(radioStep(document.getElementById("l")), 2);
  assert.equal(radioStep(document.querySelector("[value='x']")), 0);
});

test("data-sound can name each of the newer sounds", () => {
  for (const name of ["send", "receive", "warning", "delete", "undo", "like"]) {
    assert.deepEqual(cueFor(mount(`<button data-sound='${name}'>x</button>`, "button")), { name, step: 0 });
  }
});

test("a slider's step is where its value sits in its range, from 0 to 10", () => {
  const at = (attributes) => slideStep(mount(`<input type='range' ${attributes}>`, "input"));
  assert.equal(at("value='0'"), 0);
  assert.equal(at("value='50'"), 5);
  assert.equal(at("value='100'"), 10);
  assert.equal(at("min='10' max='20' value='13'"), 3);
  assert.equal(at("min='0' max='2' value='1'"), 5);
  assert.equal(at("min='5' max='5' value='5'"), 0);
});
