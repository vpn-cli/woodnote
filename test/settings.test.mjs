import "./dom.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {
  configureSound,
  isSoundEnabled,
  onSoundChange,
  setSoundEnabled,
  toggleSound,
  playSound,
  attachSounds,
} from "../dist/index.js";

// These run in order and share the package's state, as one visit to a page would.

test("sounds are on by default", () => {
  localStorage.clear();
  assert.equal(isSoundEnabled(), true);
});

test("turning sounds off is remembered under the storage key and announced", () => {
  const heard = [];
  const stop = onSoundChange((on) => heard.push(on));
  setSoundEnabled(false);
  setSoundEnabled(false); // no change, no announcement
  stop();
  setSoundEnabled(true); // no longer listening
  assert.deepEqual(heard, [false]);
  assert.equal(localStorage.getItem("woodnote"), "on");
});

test("toggleSound flips the setting and returns it", () => {
  assert.equal(toggleSound(), false);
  assert.equal(isSoundEnabled(), false);
  assert.equal(localStorage.getItem("woodnote"), "off");
  assert.equal(toggleSound(), true);
  assert.equal(localStorage.getItem("woodnote"), "on");
});

test("a new storage key reads the choice kept under it, and says so when it differs", () => {
  localStorage.setItem("my-site-sound", "off");
  const heard = [];
  const stop = onSoundChange((on) => heard.push(on));
  configureSound({ storageKey: "my-site-sound" });
  stop();
  assert.equal(isSoundEnabled(), false);
  assert.deepEqual(heard, [false]);
});

test("storageKey null remembers nothing", () => {
  const everything = () =>
    Array.from({ length: localStorage.length }, (_, i) => {
      const key = localStorage.key(i);
      return `${key}=${localStorage.getItem(key)}`;
    }).sort();
  configureSound({ storageKey: null });
  const before = everything();
  setSoundEnabled(true);
  assert.deepEqual(everything(), before);
  assert.equal(isSoundEnabled(), true);
});

test("without Web Audio, playing and listening do nothing and throw nothing", () => {
  playSound("tap");
  playSound("landing", { force: true, x: 2, step: -4 });
  const detach = attachSounds();
  document.body.innerHTML = "<button>x</button>";
  document.querySelector("button").click();
  detach();
});

test("the older names still work, as the newer ones", async () => {
  const woodnote = await import("../dist/index.js");
  assert.equal(woodnote.primeSound, woodnote.prepareSound);
  assert.equal(woodnote.isSoundLive, woodnote.isSoundUnlocked);
  assert.equal(typeof woodnote.playOnArrival, "function");
  woodnote.playOnArrival("landing", 1000);
});
