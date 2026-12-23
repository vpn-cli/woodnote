// woodnote on a server, or anywhere else without a DOM or Web Audio: nothing plays, and nothing throws,
// except what can only work with Web Audio, which says what it needs.
import test from "node:test";
import assert from "node:assert/strict";

const woodnote = await import("../dist/index.js");

test("without a window, playing, listening and the settings do nothing and throw nothing", () => {
  const { playSound, attachSounds, prepareSound, stopSounds, toggleSound, configureSound, isSoundUnlocked, createWoodnote } = woodnote;
  playSound("tap");
  prepareSound(true);
  stopSounds();
  configureSound({ kit: "felt" });
  assert.equal(typeof attachSounds(), "function");
  assert.equal(typeof toggleSound(), "boolean");
  assert.equal(isSoundUnlocked(), false);
  createWoodnote({ kit: "glass" }).playSound("tap");
});

test("rendering without Web Audio rejects, and says how to get it in Node", async () => {
  await assert.rejects(woodnote.renderSound("tap"), /node-web-audio-api/);
  await assert.rejects(woodnote.exportSound("tap"), /node-web-audio-api/);
});
