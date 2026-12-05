# Adding a citation style

ZotAcronym does not change Zotero's styles. For each supported style it ships a variant: a copy of the official style with a few extra elements in its author macros. A build script makes the variant from a pinned copy of the official file and a short spec. Adding a style means adding one spec and a few tests.

## 1. Pin the upstream file

The official file goes in `styles-src/upstream/`, unmodified. All upstream files come from one commit of the [CSL style repository](https://github.com/citation-style-language/styles).

1. Add the new spec (step 3) and list it in `styles-src/specs/index.mjs`.
2. Run `npm run styles:update`. It fetches every listed style at the latest commit, records the commit and checksums in `styles-src/upstream/SOURCE.json`, and rebuilds. Pass a commit to stay on the current one: `npm run styles:update -- <sha>`.

If the update also moves the existing styles to a newer commit, check their diffs and tests too.

A style that is not in the CSL style repository yet can still be added. Put the file in `styles-src/upstream/` yourself, after checking that it is valid CSL (Zotero refuses to install a style that fails validation). Then add an entry to `SOURCE.json` with its `sha256` and a `source` that says where it came from. The variant's header comment names that source instead of the commit, and `styles:update` leaves the file alone. `surveillance-and-society-colon.csl` is added this way. When the style reaches the repository, remove its `source` entry and run `styles:update` so it is fetched like the others.

## 2. Find the author macros

Open the upstream file and find the macros that print authors:

- the in-text macro, used in citations (for example `author-short` in APA, `author-inline` in Chicago author-date);
- the bibliography macro, used in the reference list (for example `author-bib`).

In each macro, find the `<name>` elements that print organization authors. Note their exact attributes and how many there are. Ignore `<name>` elements in branches that never apply to organizations, such as APA's personal communication format.

## 3. Write a spec

Create `styles-src/specs/<style>.mjs`. Copy `apa.mjs` or `chicago-author-date.mjs` as a start.

| Field                | Meaning                                                                                                                                                                                                                                 |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                 | The style ID from the upstream `<id>`. The variant keeps it, because Zotero keys its behaviour on the style ID.                                                                                                                         |
| `upstream`           | File name in `styles-src/upstream/`.                                                                                                                                                                                                    |
| `file`               | File name of the variant in `addon/content/styles/`.                                                                                                                                                                                    |
| `usesIntroducer`     | `true` if the style spells the name out at the first mention. Tells the plugin to work out introducing citations.                                                                                                                       |
| `bibliographyForm`   | Optional template for the reference list, such as `"{short} ({long})"`. See step 4.                                                                                                                                                     |
| `webpageKeyVariable` | Optional. A variable the plugin leaves out for a webpage without a publisher whose author has an acronym, so a style that prints a key to the abbreviation does not print it twice. Chicago author-date uses `"container-title-short"`. |
| `patches`            | One entry per macro.                                                                                                                                                                                                                    |

Each patch has:

- `macro`: the macro name.
- `select`: the complete attribute set of the `<name>` elements to patch. Matching is exact, so if upstream changes an attribute the build stops instead of guessing.
- `expect`: how many elements `select` must match in that macro. The build fails if the macro is missing or the count differs. This is how we notice that upstream was restructured.
- `operation`, one of:
  - `insert-after`: adds `insert` right after each selected element.
  - `intro-branches`: wraps the macro body in a choice between the introducing citation and later ones, copies the body into both branches, and adds `intro` after each selected element in the first copy and `later` in the second.

Shared `<institution>` elements live in `styles-src/specs/institution.mjs`.

## 4. The `<institution>` options

`<institution>` is a citeproc-js extension placed right after a `<name>`. It changes how organization names (single-field names in Zotero) are printed. The engine asks the plugin for the acronym of each organization. Organizations without an acronym, and people, print as before.

| Element                                        | What it prints for an organization with an acronym |
| ---------------------------------------------- | -------------------------------------------------- |
| `<institution institution-parts="short"/>`     | The acronym: "WHO"                                 |
| `<institution institution-parts="long"/>`      | The full name                                      |
| `<institution institution-parts="long-short">` | Full name, then acronym                            |
| `<institution institution-parts="short-long">` | Acronym, then full name                            |
| `<institution form="short"/>` plus a template  | Whatever the spec's `bibliographyForm` says        |

With `long-short` and `short-long`, an `<institution-part name="short" prefix="[" suffix="]"/>` child sets the punctuation around the acronym. APA uses this for "World Health Organization [WHO]".

`<institution form="short"/>` asks the plugin for the whole name. The plugin fills it from the spec's `bibliographyForm`, replacing `{short}` and `{long}`. Chicago author-date uses `"{short} ({long})"` for "WHO (World Health Organization)".

Lesson from Phase 0: do not write punctuation for the long form into the style when it should only appear with an acronym. Parentheses written into Chicago's style also wrapped organizations that have no acronym, giving "(World Bank)". A `bibliographyForm` template only applies when there is an acronym.

## 5. First mentions: the intro variable

Some styles spell the name out once and use the acronym afterwards. The plugin finds the citation that first mentions each organization and sets the variable `zotacronym-intro` on the engine's copy of every item by that organization in that citation.

The `intro-branches` operation tests it with:

```xml
<if variable="zotacronym-intro" position="first" match="all">
```

Both conditions are needed. The variable marks the introducing item, and `position="first"` limits the long form to that item's first citation. Later citations of the same item, and items that are not introducers, take the `<else>` branch. Set `usesIntroducer: true` in the spec so the plugin does this work for the style.

### Note styles

Note styles usually pick a different macro by position in the citation layout, for example Chicago's `citation-notes-full` (first note, author macro `author-note`) and `citation-notes-shortened-author-title` (later notes, author macro `author-short`). Before writing the spec, read the `<citation>` layout and follow which author macro each position reaches:

- A macro that only first notes reach gets `intro-branches`.
- A macro that only later notes reach (`position="subsequent"`, which in citeproc-js also covers `ibid` and `ibid-with-locator`) never sees the long form, so plain `insert-after` with the acronym is enough and keeps the diff small.
- A macro that every note reaches, as `author-short` does in Chicago's shortened notes style, gets `intro-branches`: `position="first"` still picks out the first note.

Check that the macro you patch is not also used by the bibliography or its sort keys, or the bibliography changes too. In the Chicago notes styles the bibliography uses `author-bib` only.

The golden tests must give each citation its own footnote (`noteIndex` 1, 2, 3, ...), as the `cite(..., true)` helper in `test/styles/helpers.ts` does.

## 6. Generate

```
npm run styles:build
npm run styles:check
```

The build writes the variant and updates `addon/content/styles/variants.json`. Everything outside the patched macros stays byte for byte as upstream, apart from a header comment after the XML declaration. Look at the diff to confirm:

```
diff styles-src/upstream/<style>.csl addon/content/styles/<style>.csl
```

Commit the upstream copy, `SOURCE.json`, the spec and the generated files together.

## 7. Add golden tests

Add a test file for the new style in `test/styles/` (see `chicago.test.ts`), using the helpers in `test/styles/helpers.ts`, which load the variant and answer the engine's acronym lookups without the plugin's own engine adapter. Run `npm test`, which runs them inside Zotero. Compare whole rendered strings where you can. At least cover:

- an organization with an acronym, in a citation and in the reference list;
- an organization without an acronym, which must be unchanged;
- for styles with an introducer, the first citation and a later one.

## 8. Never submit variants upstream

Variants are not valid standard CSL, and they reuse the official style IDs. They must never be submitted to the official CSL style repository or offered as installable styles. Improvements to the official styles themselves go upstream as normal, without any ZotAcronym changes.
