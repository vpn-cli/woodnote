# Releasing

Publishing a GitHub release runs [release.yml](.github/workflows/release.yml). It runs every check a push gets, the tests in Chrome, Firefox and WebKit included, then sends the package to two places:

- **npm**, as `woodnote`. This is where people install it from. The version is *staged*: it goes live only after you approve it on npmjs.com, so nothing reaches npm without you, even if the workflow were compromised.
- **GitHub Packages**, as `@vpn-cli/woodnote`. This puts it in the Packages tab of the GitHub profile. It goes live as soon as npm has staged the version, without waiting for your approval there. Installing from there needs a GitHub token, even for a public package, so the README points people to npm.

## Before a release

- If any sound changed, listen to it in every kit (`npm run review`), and put `npm run report`'s before and after in the pull request. Under semver, a sound that changes enough for a page to sound noticeably different waits for a major version.
- `npm run size` and `npm run perf`, and update the README's Performance section if the figures moved.
- In `CHANGELOG.md`, give the next version its number and date.

## Each release

1. Bump the version: `npm version patch` (or `minor`, `major`). This commits and tags, for example `v0.1.1`.
2. Push the commit and the tag: `git push --follow-tags`.
3. On GitHub, draft a release from that tag, paste its section of `CHANGELOG.md` as the notes, and publish it.

   A draft release can also name a tag that doesn't exist yet, with `main` as its target: GitHub makes the tag from `main` as it is when the release is published. 1.0.0 was prepared that way, so sounds could still change after listening without moving a tag.

4. When the workflow finishes, open [Staged Packages](https://www.npmjs.com/settings/vipin_org/staged-packages) on npmjs.com, check the version, and press **Approve**. npm asks for your security key. If **Approve** is greyed out, npm is still checking the package; wait a minute.

The release fails early if the tag and the version in `package.json` don't match. If a version is already on npm, the npm step skips it. The workflow installs a fixed version of npm, 12.2.3, which staged 0.8.0; staging needs 11.15.0 or later.

## How it was set up

These were done once, for 0.1.0, and are kept here in case they need redoing:

1. **First npm publish, by hand,** because npm can only trust a workflow for a package that already exists. npm requires two-factor on the account to publish.
2. **Trusted publisher on npmjs.com.** In the package's settings: *GitHub Actions*, owner `vpn-cli`, repository `woodnote`, workflow `release.yml`, with *Allow npm publish* left unticked so it can only stage. The connection can't be edited, only deleted and made again.
3. **GitHub Pages**, with *Source* set to *GitHub Actions*. The demo, with the listening page at `/review/`, deploys on every push to `main` that changes `demo/`, `review/` or `src/`.

GitHub Packages needs no setup: the workflow uses the token GitHub gives every run.
