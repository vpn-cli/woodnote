// A browser-like global environment for the tests that run in Node. jsdom has no Web Audio, so
// playing a sound here quietly does nothing, which is also what happens in a browser without it.
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });

for (const key of [
  "window",
  "document",
  "localStorage",
  "Element",
  "HTMLElement",
  "HTMLInputElement",
  "Event",
  "MouseEvent",
]) {
  Object.defineProperty(globalThis, key, {
    value: key === "window" ? dom.window : dom.window[key],
    configurable: true,
    writable: true,
  });
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

/** Puts `html` in the page and returns the element matching `selector`. */
export function mount(html, selector) {
  document.body.innerHTML = html;
  return selector ? document.querySelector(selector) : document.body;
}
