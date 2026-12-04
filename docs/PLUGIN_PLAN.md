# ZotAcronym plugin build plan

Status: 4 December 2026. Phases 0 to 4 are done: the data layer, the style variants for APA 7 and the three Chicago 18 styles, the engine adapter and the interface are built and tested inside Zotero. See [PHASE0_RESULTS.md](PHASE0_RESULTS.md) for the feasibility results. Phase 5 hardening that can be automated is done too, see [HARDENING_RESULTS.md](HARDENING_RESULTS.md). The release is prepared but not published (Phase 6 below). The notes behaviour is documented in the README as a convention chosen by the plugin, and section 10 still asks for confirmation. Nothing has been checked by hand in Microsoft Word, LibreOffice or Google Docs yet, and the interface has only been viewed on Linux.

## 1. Goal

ZotAcronym is a Zotero plugin that lets a Word or Google Docs document use acronyms for organization authors, following the rules of the chosen citation style, switched on or off with a checkbox.

It launches with APA 7th and Chicago 18th. Other citation styles are added later as extra style variants, without changes to the plugin's core.

| Style                    | In-text                                                                                                                      | Reference list                                                   |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| APA 7th                  | First mention "(World Health Organization [WHO], 2020)", later "(WHO, 2020)"                                                 | Full name                                                        |
| Chicago 18th author-date | "(WHO 2020)" every time                                                                                                      | "WHO (World Health Organization). 2020." filed under the acronym |
| Chicago 18th notes       | Proposed default: full name plus acronym in the first note, acronym in later notes. Needs your confirmation (see section 10) | Full name                                                        |

Scope for version 1 is organizations only. Neither style defines acronyms for personal names.

## 2. Fork or start fresh?

Start fresh, generated from the community plugin template. Do not fork an existing plugin.

- **Plugin code.** Generate a new repository from `windingwind/zotero-plugin-template` (version 3.1.0, last updated November 2026, declares support for Zotero 8.0 through 11). It is the template most current Zotero plugins start from. It gives us TypeScript, a build tool, hot reload, tests that run inside a real Zotero, and release automation. It is licensed AGPL-3.0, the same licence as Zotero, so our plugin would be AGPL-3.0 as well.
- **Why not fork the Juris-M Abbreviation Filter.** It is the closest existing plugin, but it targets Juris-M, uses the plugin architecture Zotero dropped in version 7, and by forum reports has not worked with regular Zotero since version 5.
- **Style files.** Do not hand-fork the official styles. Keep the official `apa.csl`, `chicago-author-date.csl`, `chicago-notes-bibliography.csl` and `chicago-shortened-notes-bibliography.csl` as pinned inputs, and generate our variants from them with a small patch script at build time. When the official styles change, we re-run the script and the tests tell us if anything broke. The official styles are CC BY-SA 3.0, so the variants carry that licence and attribution.

## 3. What I verified in Zotero's source code

I read the current Zotero source (main branch, 3 December 2026) to check the design against how the app really works.

1. **One plugin covers Word and Google Docs.** Both go through the same code in the desktop app (`Zotero.Integration.Session` in `integration.js`). Google Docs connects to it through `httpIntegrationClient.js`. LibreOffice uses the same path, so it should work too.
2. **The citation engine already has short-name support for organizations.** Zotero bundles citeproc-js 1.4.61. It accepts an `<institution>` element in a style with the options `long`, `short`, `long-short` and `short-long`, and it asks the host app for the short form through a lookup callback (`getAbbreviation`, category `institution-part`). Zotero only answers that callback for journal titles today. Our plugin would answer it for organization names.
3. **Per-document settings can hold our checkbox.** Zotero saves a free-form settings list inside each document and copies unknown entries forward when the user changes preferences. A setting we add travels with the file.
4. **The Document Preferences dialog has a natural slot.** Its "Advanced options" area already holds the "automatic journal abbreviations" checkbox. Ours goes beside it using the same markup and CSS classes, which is what gives it Zotero's light and dark styling without extra work.
5. **Official plugin APIs exist for the rest of the UI.** `Zotero.ItemPaneManager.registerInfoRow` adds an editable row to the item pane and supports the position "after creators". `Zotero.PreferencePanes.register` adds a pane to Zotero's settings.

**Confirmed by running it.** Phase 0 tested points 1 to 3 inside Zotero 10.0.8 with a prototype of the engine adapter. The results and the design changes they led to are in [PHASE0_RESULTS.md](PHASE0_RESULTS.md). This plan already includes those changes. Points 4 and 5 are interface work for Phase 3. They still rest on reading the source, apart from the settings pane, which the plugin skeleton already registers.

## 4. Architecture

Four layers. Only one of them touches Zotero internals.

```
zotacronym/
  addon/
    manifest.json            plugin identity, supported Zotero versions
    bootstrap.js             startup and shutdown entry points
    prefs.js                 default preference values
    locale/en-US/*.ftl       all user-facing text (Fluent)
    content/
      preferences.xhtml      settings pane
      styles/*.csl           generated style variants
  src/
    index.ts, hooks.ts       lifecycle: register on startup, undo everything on shutdown
    data/
      acronymStore.ts        read and write acronyms on items
      extraField.ts          parse and serialise the Extra line
      acronymIndex.ts        in-memory list of organization to acronym for the library
    engine/
      sessionAdapter.ts      the ONLY file that wraps Zotero internals
      firstMention.ts        works out which citation introduces each acronym
      abbreviationProvider.ts answers the engine's short-name lookups
      styleVariants.ts       maps a style ID to our variant file
    ui/
      docPrefsCheckbox.ts    checkbox in Document Preferences
      itemPaneRow.ts         "Acronym" row in the item pane
      prefsPane.ts           settings pane logic
  styles-src/
    upstream/                pinned official styles
    patch-styles.ts          build script that produces the variants
  test/
    unit/                    pure logic, no Zotero needed
    golden/                  expected citations per style
    integration/             runs inside Zotero
```

### 4.1 Data layer

- **Where the acronym lives.** A line in the item's Extra field, for example `Author Acronym: World Health Organization = WHO`. Extra already syncs across devices and group libraries, and Zotero embeds it in the document's citation data, so a collaborator who has the plugin sees the acronym even for items missing from their library. Phase 0 confirmed this.
- **Users never type that line.** They use the item pane row described in 4.4. The plugin writes the line for them.
- **Library index.** At startup the plugin builds an in-memory list of organization to acronym from the library, and keeps it current through Zotero's change notifications. This powers "apply WHO to the 14 other items by this author" and warns about conflicts, such as two different acronyms for one organization.
- **No new database tables and no private sync data.** Everything is a normal item field.

### 4.2 Engine adapter

This is the part that makes citations change. It wraps four functions on `Zotero.Integration.Session`. Each wrapper calls the original, restores it on shutdown, and falls back to Zotero's normal behaviour if anything throws. A plugin bug must never break someone's document.

| Wrapped function                                                         | What our wrapper does                                                                                                                                                                            |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `setData` (builds the engine when a document opens or its style changes) | If the checkbox is on and we have a variant for the chosen style, build the engine from our variant file and attach the abbreviation provider. The document still records the standard style ID. |
| `setDocPrefs` (runs the Document Preferences dialog)                     | Passes the checkbox state in and out, and asks Zotero to refresh every citation when it changes.                                                                                                 |
| `_updateCitations` (formats citations)                                   | Before formatting, works out which cited item introduces each acronym. If that changed, marks the affected citations for refresh.                                                                |

**First mention logic.** APA's rule is per organization, not per source. If a document cites two WHO reports, only the very first WHO citation shows the full name. The engine tracks first and later citations per source only. So the plugin walks the citations in document order and finds the first citation that mentions each organization. Every item by that organization in that citation is flagged as an "introducer", which keeps several works cited together grouped as "(World Health Organization [WHO], 2020, 2021)". The style variant then shows the long form only when the item is an introducer and it is that item's first citation. Chicago author-date needs none of this, since it uses the acronym everywhere.

The flag is set on the engine's private copy of the item, never on the data Zotero stores in the document. The engine does not refresh an older citation by itself when the introduction moves, so the plugin marks the affected citations for refresh.

**Setting values.** The per-document setting is stored as the text "on" or "off". Zotero's older document format drops settings whose value is false, which would make "off" look the same as "never set".

**Document stays portable.** Because the document keeps the standard style ID, a collaborator without the plugin can open and refresh it. They get full names instead of acronyms, and nothing breaks. Acronyms return the next time someone with the plugin refreshes.

### 4.3 Style variants

- Generated at build time from the pinned official styles. The patch script adds the `<institution>` element to the in-text and bibliography author macros and adds the introducer condition for APA.
- Each variant comes with a small settings entry for forms the style file cannot express safely. Chicago's bibliography form, "WHO (World Health Organization)", is supplied this way. Written into the style, the parentheses also appeared around organizations that have no acronym.
- Loaded from the plugin's own files and held in memory. They are never installed into the user's style list, so there are no confusing duplicate "APA" entries.
- They use a citeproc-js extension, so they are not valid standard CSL and cannot be submitted to the official style repository. The supplementary CSL plan covers what would make that possible.
- Golden tests pin the expected output for each style across single organization, two organizations, person plus organization, organization with no acronym, repeated citations, and multi-source citations.

### 4.4 User interface

All UI uses Zotero's own widgets, classes and CSS variables. No hard-coded colours, which is what makes light and dark themes work on macOS, Windows and Linux. All text goes through Fluent files so it can be translated.

1. **Document Preferences checkbox.** "Use acronyms for organization authors", with a one-line description, placed beside Zotero's journal abbreviation checkbox. Hidden when the selected style has no variant, which mirrors how Zotero hides its own abbreviation checkbox. This is the on and off switch you asked for, and it is the same dialog in Word and Google Docs.
2. **Item pane row.** An editable "Acronym" row directly under the creators, shown only when the item has an organization author. Registered through the official item pane API.
3. **Settings pane.** A plugin pane in Zotero's settings with the default for new documents and a table of all organizations and acronyms in the library, with edit, "apply to all items" and conflict warnings.

## 5. Best practices this plan follows

- TypeScript with `zotero-types` for type checking against Zotero's APIs.
- `zotero-plugin-scaffold` for build, hot reload, in-app tests and releases.
- Bootstrap lifecycle done properly. Everything registered at startup is removed at shutdown, so the plugin can be disabled or updated without restarting Zotero.
- Official APIs first. Internal functions are wrapped in exactly one file with feature detection and safe fallback.
- Fluent for strings, Zotero CSS variables for colour, native widgets for controls.
- ESLint and Prettier from the template, enforced in CI.
- `manifest.json` declares a tested version range, raised only after tests pass on the new Zotero version.
- Auto-update through a GitHub Releases update manifest.

## 6. Phases

**Phase 0. Feasibility test. Done, all points confirmed.** Run Zotero's engine with a hand-patched APA style and confirm the following. This decides the engine design before we build around it. The prototype has since been replaced by `src/engine/`, tested in `test/engine/`.

- The `<institution>` element works in a standard style with Zotero's organization names.
- Lists that mix people and organizations still format correctly.
- Sorting and year suffixes (2020a, 2020b) are unchanged for APA and follow the acronym for Chicago.
- The introducer flag gives correct first mention behaviour across several sources by one organization.
- The Extra line reaches the document's embedded citation data.
- A custom per-document setting survives a save and reopen in Word and in Google Docs.

The last point was confirmed for both of Zotero's document formats and through a simulated document session. It still needs a manual check in real Word and Google Docs, which this test environment cannot run.

The fallback design was not needed.

**Phase 1. Scaffold and data layer.** Repository from the template, CI, Extra parsing, acronym store, library index, unit tests.

**Phase 2. Engine adapter with APA 7.** Session wrappers, first mention tracker, APA variant, golden tests, manual checks in Word and Google Docs.

**Phase 3. User interface.** Document Preferences checkbox, item pane row, settings pane, light and dark review on all three platforms.

**Phase 4. Chicago 18.** Author-date first, then the two notes styles once the notes behaviour is agreed.

**Phase 5. Hardening.** Word on Windows and macOS, Google Docs in Chrome and Firefox, LibreOffice. Collaborator without the plugin. Zotero's delayed citation update mode. A 500-citation document for speed. Keyboard and screen reader checks.

**Phase 6. Release. Prepared, not published.** Signed-off release build, update manifest, user guide, listing on Zotero's plugin page, forum announcement.

- Prepared in the repository: the release pipeline was checked and the release notes now come from `CHANGELOG.md`; the plugin's own icon replaces the template placeholder; the README is a user guide; [RELEASING.md](RELEASING.md) lists the release steps; [MANUAL_TESTS.md](MANUAL_TESTS.md) is the hand test plan; `CHANGELOG.md` describes 0.1.0; drafts for the forum post and the plugin directory are in [release/](release/).
- Still needs a person: run the manual tests in Word on Windows and macOS, Google Docs in Chrome and Firefox, and LibreOffice, including light and dark mode on Windows and macOS; fix or document what fails; tag and publish `0.1.0-beta.1` as a pre-release following RELEASING.md; check the published xpi and update manifest; post the forum announcement.
- Zotero has no official plugin directory to submit to yet (its plugins page says one is planned). See [release/PLUGIN_DIRECTORY.md](release/PLUGIN_DIRECTORY.md) for what was found and the community lists.

## 7. Testing

- **Unit tests** for Extra parsing, the index and the first mention tracker.
- **Golden tests** that run the engine with each variant and compare against expected citations and bibliographies.
- **Integration tests** inside Zotero through the scaffold, covering the wrappers and UI registration.
- **Scheduled run against Zotero beta**, so we hear about internal changes before users do.
- **Manual matrix** before each release: Word and Google Docs, each style, light and dark.

## 8. Risks

| Risk                                                          | Mitigation                                                                                              |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Zotero changes the internal functions we wrap                 | One adapter file, feature detection, fail-safe fallback, tests against beta, conservative version range |
| Official styles are restructured and our patch stops applying | Pinned inputs, patch script fails loudly, golden tests                                                  |
| Collaborators without the plugin                              | Document keeps the standard style, so they see full names and nothing breaks. Documented clearly        |
| Engine extension behaves differently than the code suggests   | Retired. Phase 0 confirmed the behaviour, and its tests keep checking it on new Zotero versions         |
| Zotero web library, mobile apps and ZoteroBib                 | Out of reach for a desktop plugin. They show full names                                                 |

## 9. Known limits for version 1

- Organizations only.
- An item with several organization authors is introduced as a whole. If one of them was already introduced earlier, it is spelled out again beside the new one, for example "(Centers for Disease Control and Prevention [CDC] & World Health Organization [WHO], 2018)".
- Acronym introduced by Zotero in the citation. If you would rather introduce an acronym yourself in running text, a per-organization "already introduced" override is a candidate for version 1.1.
- APA's narrative form, "World Health Organization (WHO, 2020)", depends on how Zotero exposes narrative citations. To be checked in Phase 2.

## 10. Decisions needed from you

1. **Chicago notes behaviour.** Is the proposed default in section 1 what you want? Phase 0 produced real sample output for it, shown in PHASE0_RESULTS.md. I could not read the Chicago Manual's paywalled text, so the author-date rule comes from university guides to section 13.127, and the notes rule is my proposal.
2. **Checkbox placement.** Beside the journal abbreviation checkbox under "Advanced options" (most native), or always visible under the style list (easier to find).
3. **Licence.** AGPL-3.0 follows from the template. The name is settled as ZotAcronym.
