import "./dom.mjs";
import { mount } from "./dom.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { cueFor, defineSound, playSound } from "../dist/index.js";

/** Runs `action` and returns what it sent to console.warn. */
function warnings(action) {
  const said = [];
  const warn = console.warn;
  console.warn = (...args) => said.push(args.join(" "));
  try {
    action();
  } finally {
    console.warn = warn;
  }
  return said;
}

const chirp = { play: ({ chime, note }) => chime(note(10)) };

test("defineSound returns the name it was given", () => {
  assert.equal(defineSound("chirp", chirp), "chirp");
});

test("data-sound takes a defined sound, with its step", () => {
  defineSound("coin", chirp);
  const el = mount("<button data-sound='coin' data-sound-step='2'>Collect</button>", "button");
  assert.deepEqual(cueFor(el), { name: "coin", step: 2 });
});

test("data-sound names nothing until the sound is defined", () => {
  const el = mount("<button data-sound='later'>x</button>", "button");
  assert.deepEqual(cueFor(el), { name: "tap" });
  defineSound("later", chirp);
  assert.deepEqual(cueFor(el), { name: "later", step: 0 });
});

test("names data-sound already uses, a missing name and a missing play are refused with a warning", () => {
  const said = warnings(() => {
    defineSound("none", chirp);
    defineSound("custom", chirp);
    defineSound("", chirp);
    defineSound("nothing", { room: 0.2 });
  });
  assert.equal(said.length, 4);
  assert.match(said[0], /"none" already means data-sound="none"/);
  assert.match(said[3], /"nothing" needs a play function/);
  assert.equal(cueFor(mount("<button data-sound='none'>x</button>", "button")), null);
  assert.deepEqual(cueFor(mount("<button data-sound='nothing'>x</button>", "button")), { name: "tap" });
});

test("playing a sound that doesn't exist warns once and throws nothing", () => {
  const said = warnings(() => {
    playSound("missing");
    playSound("missing", { force: true });
  });
  assert.equal(said.length, 1);
  assert.match(said[0], /no sound called "missing"/);
});

