# Style sources

This folder holds what the plugin's citation style variants are built from.

- `upstream/` has unmodified copies of official styles from the [CSL style repository](https://github.com/citation-style-language/styles), all fetched at the one commit recorded in `upstream/SOURCE.json` together with a checksum of each file. A style that is not in that repository yet, such as `surveillance-and-society-colon.csl`, has a `source` entry in `SOURCE.json` that says where its copy came from. `styles:update` keeps such copies as they are.
- `specs/` has one patch spec per style. A spec names the macros to change and how.
- `patch-styles.mjs` applies the specs and writes the variants and their manifest, `variants.json`, to `addon/content/styles/`.
- `update-upstream.mjs` fetches newer upstream copies.

## Commands

| Command                            | What it does                                                                               |
| ---------------------------------- | ------------------------------------------------------------------------------------------ |
| `npm run styles:build`             | Regenerates the variants and manifest from the pinned copies. Works offline.               |
| `npm run styles:check`             | Fails if the committed variants differ from a fresh build. CI runs it.                     |
| `npm run styles:update [-- <sha>]` | Fetches the upstream styles at the latest commit, or the one given, then rebuilds. Online. |

Never edit the upstream copies or the generated files by hand. The build refuses upstream files that do not match their checksum, and the check fails on hand-edited output.

How to add a style is described in [docs/ADDING_A_STYLE.md](../docs/ADDING_A_STYLE.md).

## Licence and attribution

The official CSL styles are licensed under the [Creative Commons Attribution-ShareAlike 3.0 Unported licence](https://creativecommons.org/licenses/by-sa/3.0/). The copies in `upstream/` keep their original authors, contributors and licence notice in their `<info>` blocks. The variants in `addon/content/styles/` are adaptations of those styles and are shared under the same licence, with the same attribution. Each variant also states in a comment which upstream file and commit it was made from.

## Not standard CSL

The variants use `<institution>`, an extension element of the citeproc-js engine that Zotero uses. They are not valid standard CSL. They keep the upstream style ID on purpose, because Zotero keys its behaviour on that ID, so they would also clash with the real styles. Never submit them to the official style repository or install them as ordinary styles.
