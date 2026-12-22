import "./dom.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { configureSound, getSoundConfig, isSoundEnabled, onSoundChange, setSoundEnabled } from "../dist/index.js";

// These run in order and share the package's state, as one visit to a page would.

test("with defaultOn false, a visitor who hasn't chosen hears nothing, and nothing is written", () => {
  localStorage.clear();
  const heard = [];
  const stop = onSoundChange((on) => heard.push(on));
  configureSound({ defaultOn: false });
  stop();
  assert.equal(isSoundEnabled(), false);
  assert.equal(getSoundConfig().defaultOn, false);
  assert.deepEqual(heard, [false]);
  assert.equal(localStorage.getItem("woodnote"), null);
});

test("the visitor's choice wins over the default, whichever way it goes", () => {
  setSoundEnabled(true);
  configureSound({ defaultOn: true });
  configureSound({ defaultOn: false });
  assert.equal(isSoundEnabled(), true);
  setSoundEnabled(false);
  configureSound({ defaultOn: true });
  assert.equal(isSoundEnabled(), false);
});

test("a choice kept from an earlier visit is read, not overwritten", () => {
  localStorage.setItem("site-sound", "on");
  configureSound({ storageKey: "site-sound", defaultOn: false });
  assert.equal(isSoundEnabled(), true);
  assert.equal(localStorage.getItem("site-sound"), "on");
});

test("a defaultOn that isn't true or false is reported and the current one kept", () => {
  const said = [];
  const warn = console.warn;
  console.warn = (...args) => said.push(args.join(" "));
  try {
    configureSound({ defaultOn: "no" });
  } finally {
    console.warn = warn;
  }
  assert.equal(getSoundConfig().defaultOn, false);
  assert.match(said[0], /defaultOn is true or false, not "no"/);
});
