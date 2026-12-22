# Releasing

Publishing a GitHub release runs [release.yml](.github/workflows/release.yml). It tests the package, then sends it to two places:

- **npm**, as `woodnote`. This is where people install it from. The version is *staged*: it goes live only after you approve it on npmjs.com, so nothing reaches npm without you, even if the workflow were compromised.
- **GitHub Packages**, as `@vpn-cli/woodnote`. This puts it in the Packages tab of the GitHub profile, and it goes live straight away. Installing from there needs a GitHub token, even for a public package, so the README points people to npm.

## Each release

1. Bump the version: `npm version patch` (or `minor`, `major`). This commits and tags, for example `v0.1.1`.
2. Push the commit and the tag: `git push --follow-tags`.
3. On GitHub, draft a release from that tag and publish it.
4. When the workflow finishes, open [Staged Packages](https://www.npmjs.com/settings/vipin_org/staged-packages) on npmjs.com, check the version, and press **Approve**. npm asks for your security key. If **Approve** is greyed out, npm is still checking the package; wait a minute.

The release fails early if the tag and the version in `package.json` don't match. If a version is already on npm, the npm step skips it.

## How it was set up

These were done once, for 0.1.0, and are kept here in case they need redoing:

1. **First npm publish, by hand,** because npm can only trust a workflow for a package that already exists. npm requires two-factor on the account to publish.
2. **Trusted publisher on npmjs.com.** In the package's settings: *GitHub Actions*, owner `vpn-cli`, repository `woodnote`, workflow `release.yml`, with *Allow npm publish* left unticked so it can only stage. The connection can't be edited, only deleted and made again.
3. **GitHub Pages**, with *Source* set to *GitHub Actions*. The demo deploys on every push to `main` that changes `demo/` or `src/`.

GitHub Packages needs no setup: the workflow uses the token GitHub gives every run.
