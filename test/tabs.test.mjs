import "./dom.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { configureSound, isSoundEnabled, onSoundChange } from "../dist/index.js";

/** What a browser does here when another tab of the site changes `key`, or clears storage with a null key. */
function fromAnotherTab(key, newValue) {
  if (key === null) localStorage.clear();
  else localStorage.setItem(key, newValue);
  window.dispatchEvent(new window.StorageEvent("storage", { key, newValue, storageArea: localStorage }));
}

// These run in order and share the package's state, as one visit to a page would.

test("turning sound off in another tab turns it off here, and says so", () => {
  localStorage.clear();
  assert.equal(isSoundEnabled(), true);
  const heard = [];
  const stop = onSoundChange((on) => heard.push(on));
  fromAnotherTab("woodnote", "off");
  assert.equal(isSoundEnabled(), false);
  fromAnotherTab("woodnote", "on");
  stop();
  assert.equal(isSoundEnabled(), true);
  assert.deepEqual(heard, [false, true]);
});

test("another tab's change to some other key changes nothing", () => {
  const heard = [];
  const stop = onSoundChange((on) => heard.push(on));
  fromAnotherTab("something-else", "off");
  stop();
  assert.equal(isSoundEnabled(), true);
  assert.deepEqual(heard, []);
});

test("storage cleared in another tab leaves the visitor with the default", () => {
  configureSound({ defaultOn: false });
  fromAnotherTab("woodnote", "on");
  assert.equal(isSoundEnabled(), true);
  fromAnotherTab(null, null);
  assert.equal(isSoundEnabled(), false);
});
