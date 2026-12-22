# Contributing

Thanks for helping. Bug reports, sounds that grate, and fixes are all welcome.

## Reporting

- **A bug:** open an issue with the browser and its version, the operating system, and the smallest page that shows it. Say what you heard and what you expected to hear.
- **A sound:** if a sound is too loud, too alike another, late, or tiring after a while, say which sound, which kit, key and scale, and where it plays on your page. `npm run review` (below) shows its measurements.

## Working on it

```sh
npm install
npm test                 # builds, then runs the unit tests and the browser tests in Chrome
npm run test:browser -- firefox
npm run test:browser -- webkit   # WebKit has no Web Audio on Windows: run this on Linux or macOS
npm run demo             # serves the demo at the address it prints
```

The browser tests need Chrome installed, and Firefox and WebKit from Playwright: `npx playwright-core install firefox webkit`.

Before a pull request:

- `npm test` passes.
- `npm run size` passes: CI fails a pull request that grows a bundle past its budget.
- New behaviour has a test, in `test/browser.test.mjs` if it depends on what is heard.
- The README says what changed for someone using woodnote, and `CHANGELOG.md` lists it under the next version.

[docs/how-it-works.md](docs/how-it-works.md) explains the parts that took the most finding out.

## Changing a sound

A sound is heard on every page that uses woodnote, so changes to sounds go slowly. Under [semantic versioning](CHANGELOG.md), a sound changing enough that a page sounds noticeably different waits for a major version.

1. `npm run review` and open the `/review/` page it prints. It plays every sound in every kit and measures loudness, peak, length, how late each starts, clicks, and which pairs sound most alike.
2. Make the change, and listen in all four kits, at a low and a normal volume, and twenty times in a row.
3. `npm run report` prints the measurements as Markdown: put the before and after for the sounds you changed in the pull request.

## Code style

TypeScript, ES2020, no dependencies at run time. Comments say why, in plain words. Commit messages follow [Conventional Commits](https://www.conventionalcommits.org): `fix:`, `feat:`, `docs:`, `test:`, `chore:`.
