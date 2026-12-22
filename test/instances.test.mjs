import "./dom.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { createWoodnote, defineSound, getSoundConfig, hasSound, isSoundEnabled, setSoundEnabled } from "../dist/index.js";

test("a woodnote of its own keeps its own kit, key, scale and volume", () => {
  const widget = createWoodnote({ kit: "glass", key: "A", scale: "minor", volume: 0.5 });
  const { kit, key, scale, volume } = widget.getSoundConfig();
  assert.deepEqual({ kit, key, scale, volume }, { kit: "glass", key: "A", scale: "minor", volume: 0.5 });
  widget.configureSound({ kit: "felt" });
  assert.equal(widget.getSoundConfig().kit, "felt");
  const page = getSoundConfig();
  assert.deepEqual({ kit: page.kit, key: page.key, volume: page.volume }, { kit: "wood", key: "D", volume: 1 });
});

test("woodnotes that remember the choice under one key share it at once on the page", () => {
  localStorage.clear();
  const widget = createWoodnote();
  const heard = [];
  const stop = widget.onSoundChange((on) => heard.push(on));
  assert.equal(widget.isSoundEnabled(), true);
  setSoundEnabled(false);
  assert.equal(widget.isSoundEnabled(), false, "the widget didn't follow the page");
  widget.setSoundEnabled(true);
  assert.equal(isSoundEnabled(), true, "the page didn't follow the widget");
  stop();
  assert.deepEqual(heard, [false, true]);
});

test("a woodnote with its own storage key keeps its own choice", () => {
  localStorage.clear();
  setSoundEnabled(true);
  const widget = createWoodnote({ storageKey: "widget-sound" });
  widget.setSoundEnabled(false);
  assert.equal(isSoundEnabled(), true);
  assert.equal(localStorage.getItem("widget-sound"), "off");
  const forgetful = createWoodnote({ storageKey: null, defaultOn: false });
  assert.equal(forgetful.isSoundEnabled(), false);
  setSoundEnabled(false);
  setSoundEnabled(true);
  assert.equal(forgetful.isSoundEnabled(), false, "a woodnote that remembers nothing followed the page");
});

test("a sound defined on a woodnote is its own; one defined for all is everyone's", () => {
  const widget = createWoodnote();
  const ping = widget.defineSound("ping", { play: ({ mallet, note }) => mallet(note(5)) });
  assert.equal(ping, "ping");
  assert.equal(widget.hasSound("ping"), true);
  assert.equal(hasSound("ping"), false);
  defineSound("pong", { play: ({ chime, note }) => chime(note(7)) });
  assert.equal(widget.hasSound("pong"), true);
  assert.equal(hasSound("pong"), true);
  assert.equal(createWoodnote().hasSound("ping"), false);
});

test("a bad setting given to createWoodnote is reported and the default kept", () => {
  const warnings = [];
  const warn = console.warn;
  console.warn = (message) => warnings.push(message);
  let widget;
  try {
    widget = createWoodnote({ kit: "brass", storageKey: 42 });
  } finally {
    console.warn = warn;
  }
  assert.equal(widget.getSoundConfig().kit, "wood");
  assert.equal(widget.getSoundConfig().storageKey, "woodnote");
  assert.equal(warnings.length, 2);
});
