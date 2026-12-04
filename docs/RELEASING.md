# Releasing ZotAcronym

This is the checklist for publishing a version. Nothing here has been run for real yet. The first release has not been tagged.

## How the pipeline works

The release tooling comes from [zotero-plugin-scaffold](https://github.com/zotero-plugin-dev/zotero-plugin-scaffold) 0.9, as set up by the plugin template.

- `npm run build` builds `.scaffold/build/zotacronym.xpi` in production mode and type-checks the source. It also writes `update-beta.json`, and for a version without a pre-release suffix also `update.json`. Both list the new version, its download link `https://github.com/patrick-mikk/ZotAcronym/releases/download/v<version>/zotacronym.xpi`, its SHA-512 hash and the Zotero versions from the manifest (`strict_min_version` 8.0, `strict_max_version` 11.\*).
- The manifest's `update_url` depends on the version being built. A pre-release such as `0.1.0-beta.1` points to `.../releases/download/release/update-beta.json`, a normal release to `.../releases/download/release/update.json`. So beta testers also get later betas, while people on a normal release only get normal releases. `update-beta.json` is rewritten on every release, so beta testers move on to the next normal release too.
- `npm run release` on your own computer only bumps the version. It sets `version` in `package.json` and `package-lock.json`, commits `chore(publish): release v<version>`, tags `v<version>` and pushes both. It does not build or upload anything.
- Pushing a `v*` tag starts `.github/workflows/release.yml`. It runs the shared workflow from `zotero-plugin-dev/workflows`, which checks out the tag, runs `npm run build` and then `npm run release`. Inside CI, `npm run release` does not bump anything. It creates the GitHub release `v<version>` (marked as a pre-release when the version has a suffix), uploads `zotacronym.xpi`, and uploads the update manifests to a separate release with the tag `release`, named "Release Manifest". That release must stay in place, since every installed copy checks it for updates.
- The release notes are the matching section of `CHANGELOG.md`, chosen in `zotero-plugin.config.ts`. A pre-release uses its own section if there is one, otherwise the section of the version it leads to, so `0.1.0-beta.1` uses `## [0.1.0]`.

## One-time repository settings

- **Actions may write.** The release workflow asks for `contents: write`. If the repository or organization restricts the default `GITHUB_TOKEN`, allow it under Settings > Actions > General > Workflow permissions.
- **Immutable releases.** If immutable releases are switched on for the repository, the "Release Manifest" release can no longer be updated once it is published, and the release fails. Leave the setting off, or let the first release create "Release Manifest" before switching it on.
- **Branch protection.** `npm run release` pushes a commit straight to `main`. If `main` only accepts pull requests, use the manual route in step 3 below.

## Before tagging

Work on an up-to-date `main` with a clean working tree.

1. CI is green on `main`.
2. Run the checks locally:

   ```bash
   npm ci
   npm run lint:check
   npm run styles:check
   npm run build
   xvfb-run -a npm test     # or npm test with a display
   ```

3. Look inside the built package:

   ```bash
   unzip -l .scaffold/build/zotacronym.xpi
   unzip -p .scaffold/build/zotacronym.xpi manifest.json
   ```

   It should hold `bootstrap.js`, `manifest.json`, `prefs.js`, `content/scripts/zotacronym.js`, `content/preferences.xhtml`, `content/preferences.css`, the four `.csl` files and `variants.json` in `content/styles/`, the icons in `content/icons/` and the three `zotacronym-*.ftl` files in `locale/en-US/`. No tests and no source maps. Check that the manifest shows the right name, description, version and Zotero range.

4. Check the Zotero range. `strict_max_version` in `addon/manifest.json` should not be higher than the newest Zotero version the tests have passed on. Raise it only after the tests pass on the new version.
5. Do the manual tests in [MANUAL_TESTS.md](MANUAL_TESTS.md) with the built xpi, and fill in its results table. Anything that fails either gets fixed or goes into the known limits in `README.md` and `CHANGELOG.md`.
6. Update `CHANGELOG.md`. Move the entries from `## [Unreleased]` into a section for the new version, and add the date to the heading when it is a normal release, for example `## [0.1.0] - 2027-01-15`. Commit this to `main` before releasing.

## Release

The first release must be a beta, published as a GitHub pre-release. Use `0.1.0-beta.1`. Make later betas `0.1.0-beta.2` and so on, and release `0.1.0` once the beta has been tried in Word and Google Docs by people other than the author.

1. On `main`, with the changelog committed, run:

   ```bash
   npm run release -- 0.1.0-beta.1
   ```

   It shows the planned change and asks for confirmation, then commits, tags `v0.1.0-beta.1` and pushes.

2. Watch the Release workflow in the Actions tab. It should end with a pre-release "Release v0.1.0-beta.1" holding `zotacronym.xpi`, and a "Release Manifest" release holding `update-beta.json`. A beta does not write `update.json`, so that file appears only with the first normal release.

3. Manual route, if `main` is protected or `npm run release` cannot push. Open a pull request that only sets `"version": "0.1.0-beta.1"` in `package.json` and `package-lock.json`, merge it, then tag the merge commit and push the tag:

   ```bash
   git switch main && git pull
   git tag v0.1.0-beta.1
   git push origin v0.1.0-beta.1
   ```

   The tag must match the version in `package.json` exactly, with a leading `v`.

If the workflow fails while the GitHub release is still a draft, fix the cause and re-run the failed job. The release step finds the draft and continues with it. If something is wrong with a release that was already published, do not move or reuse its tag. Release the next beta number instead.

## After the release

1. Download `zotacronym.xpi` from the release page, install it in a clean Zotero profile with Tools > Plugins > Install Plugin From File, and check that the version shown matches and the settings pane opens.
2. Open `https://github.com/patrick-mikk/ZotAcronym/releases/download/release/update-beta.json` (and `update.json` after a normal release) and check that it lists the new version and the right download link.
3. From the second release on, install the previous version, then use "Check for Updates" in the gear menu of Tools > Plugins and confirm Zotero offers the new one.
4. Post the announcement and the plugin directory request. Drafts are in [release/FORUM_POST.md](release/FORUM_POST.md) and [release/PLUGIN_DIRECTORY.md](release/PLUGIN_DIRECTORY.md). Update them for the actual version first.
5. Add a new empty `## [Unreleased]` section to `CHANGELOG.md` if it is missing.

## Icons

`addon/content/icons/icon.svg` is the source of `icon-48.png` and `icon-96.png`, which the manifest uses. After changing the SVG, render both PNGs again at their size, for example with `rsvg-convert -w 48 -h 48 icon.svg -o icon-48.png`. `pane.svg` is the single-colour icon for the settings sidebar. It uses `context-fill`, so Zotero draws it in the sidebar's text colour in light mode, dark mode and when selected.

The Author Acronyms section has its own purple icon, an organization building with an "A" tag: `section-16.svg` for the section header and `section-20.svg` for the item pane's side bar, each with a `-dark` copy in a lighter purple for dark mode. All four share one drawing, so change them together. The purple is `#8a3fd1` in light mode and `#bb8cf2` in dark mode, the same values as `--zotacronym-purple` in `addon/content/itemPane.css`.
