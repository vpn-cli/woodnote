# Releasing

Publishing a GitHub release runs [release.yml](.github/workflows/release.yml). It tests the package, then publishes it to two places:

- **npm**, as `woodnote`. This is where people install it from.
- **GitHub Packages**, as `@vpn-cli/woodnote`. This puts it in the Packages tab of the GitHub profile. Installing from there needs a GitHub token, even for a public package, so the README points people to npm.

## One-time setup

1. **First npm publish, by hand.** npm can only trust a workflow for a package that already exists, so the first version goes out from your machine:

   ```sh
   npm login
   npm test
   npm publish --access public
   ```

2. **Trust the release workflow on npm.** On npmjs.com, open the package's settings, choose *Trusted publisher*, then *GitHub Actions*, and enter owner `vpn-cli`, repository `woodnote` and workflow `release.yml`. From then on the workflow publishes without any stored token.

3. **Publish a GitHub release for `v0.1.0`.** The npm job sees 0.1.0 is already there and skips it, and GitHub Packages gets its first version.

4. **Turn on the demo page.** In the GitHub repo's settings, open *Pages* and set *Source* to *GitHub Actions*. The demo then deploys on every push to `main` that changes `demo/` or `src/`.

GitHub Packages needs no setup: the workflow uses the token GitHub gives every run.

## Each release

1. Bump the version: `npm version patch` (or `minor`, `major`). This commits and tags, for example `v0.1.1`.
2. Push the commit and the tag: `git push --follow-tags`.
3. On GitHub, draft a release from that tag and publish it.

The release fails early if the tag and the version in `package.json` don't match.
