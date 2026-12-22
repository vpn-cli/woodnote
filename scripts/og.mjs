// Draws the demo's link preview, demo/assets/og.png (1200 x 630), from the demo's own type, colours and
// marimba. Run it again after changing them: node scripts/og.mjs
import { chromium } from "playwright-core";
import { serve } from "./serve.mjs";

const bars = [9.5, 8.875, 8.25, 7.625, 7, 6.375, 5.75]
  .map((rem) => `<span class="bar" style="height: ${rem * 1.45}rem"></span>`)
  .join("");

const html = `<!doctype html>
<html>
  <head>
    <link rel="stylesheet" href="/demo/assets/font.css" />
    <style>
      * { box-sizing: border-box; }
      html, body { margin: 0; }
      body {
        width: 1200px;
        height: 630px;
        display: grid;
        grid-template-columns: 1fr 470px;
        gap: 48px;
        padding: 64px;
        background: #ffffff;
        color: #171717;
        font-family: "Figtree", sans-serif;
      }
      .words { display: flex; flex-direction: column; }
      .brand { display: flex; align-items: center; gap: 12px; font-size: 26px; font-weight: 640; letter-spacing: -0.02em; }
      .mark { display: flex; align-items: end; gap: 3px; height: 24px; }
      .mark i { width: 6px; border-radius: 2px; }
      h1 { margin: auto 0 0; font-size: 76px; font-weight: 640; letter-spacing: -0.04em; line-height: 1.02; }
      p { margin: 24px 0 0; max-width: 21em; color: #6b6b6b; font-size: 25px; line-height: 1.4; }
      code {
        align-self: start;
        margin-top: 36px;
        padding: 12px 18px;
        border: 1px solid #e5e5e5;
        border-radius: 12px;
        font: 600 21px ui-monospace, "Cascadia Mono", Consolas, monospace;
      }
      code span { color: #a3a3a3; margin-right: 10px; }
      .stage {
        position: relative;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 14px;
        border: 1px solid #efefef;
        border-radius: 24px;
        background: #fafafa;
      }
      .stage::before, .stage::after {
        content: "";
        position: absolute;
        left: 8%;
        right: 8%;
        height: 1px;
        background: #e5e5e5;
      }
      .stage::before { top: 34%; }
      .stage::after { bottom: 34%; }
      .bar {
        position: relative;
        z-index: 1;
        width: 44px;
        border-radius: 10px;
        background:
          radial-gradient(circle at 50% 22%, #6f482d 0 2.5px, transparent 3px),
          radial-gradient(circle at 50% 78%, #6f482d 0 2.5px, transparent 3px),
          linear-gradient(90deg, #93603c, #b37a50 30%, #d39f72 55%, #b37a50 80%, #93603c);
        box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.28), 0 1px 2px rgba(0, 0, 0, 0.12), 0 8px 18px -10px rgba(0, 0, 0, 0.4);
      }
    </style>
  </head>
  <body>
    <div class="words">
      <div class="brand">
        <span class="mark"><i style="height: 24px; background: #c4824f"></i><i style="height: 19px; background: #d1945f"></i><i style="height: 14px; background: #dfac7c"></i></span>
        woodnote
      </div>
      <h1>Interface sounds,<br />all in one key.</h1>
      <p>Taps, switches, menus and messages, made in the browser as they play. No audio files.</p>
      <code><span>$</span>npm i woodnote</code>
    </div>
    <div class="stage">${bars}</div>
  </body>
</html>`;

const server = await serve(0);
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.route("**/og", (route) => route.fulfill({ contentType: "text/html", body: html }));
await page.goto(`http://127.0.0.1:${server.address().port}/og`);
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: "demo/assets/og.png" });
await browser.close();
server.close();
console.log("wrote demo/assets/og.png");
