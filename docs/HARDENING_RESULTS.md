# Phase 5 results: automated hardening

Date: 4 December 2026. Tested on Zotero 10.0.8 for Linux, inside the test runner, against the in-memory stand-in for a word processor document that the other engine tests use. Nothing here was checked in real Word, Google Docs or LibreOffice, or on macOS or Windows.

## What is now tested

| Area                            | Test file                                                       | What it covers                                                                                                                                                                                                                                                                                                         |
| ------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Whole setting flow              | `test/engine/endToEnd.test.ts`                                  | Zotero's real Document Preferences window, opened by Zotero's real `Session.setDocPrefs` through the adapter, with the injected checkbox. Clicking it and pressing OK switches the document on and off; Cancel changes nothing; style switches keep the choice.                                                        |
| Delayed citation updates        | `test/engine/delayed.test.ts`                                   | Citations inserted with "Automatically update citations" off, then Refresh; bibliography in delayed mode; turning the setting on and off in delayed mode; switching back to automatic updates.                                                                                                                         |
| Collaborator without the plugin | `test/engine/collaborator.test.ts`                              | APA and Chicago author-date, in both document data formats (XML and the older JSON): stock output, no errors, the `zotAcronym` setting and the format survive Refresh, a new citation and Document Preferences, and acronyms return with the plugin.                                                                   |
| Speed                           | `test/engine/performance.test.ts`                               | A 120-citation document by default with structural checks; `ZOTACRONYM_BENCH=1` runs the 500-citation benchmark below.                                                                                                                                                                                                 |
| Edge cases                      | `test/engine/robustness.test.ts`                                | Several documents at once, a copied document sharing its Zotero session, switching between two variant styles, uncited items added and removed in the bibliography editor, the citation dialog preview, items deleted while a document is open, changed creators, notes moved in the document, de-DE, fr-FR and en-GB. |
| Keyboard and screen readers     | `test/ui/docPrefsCheckbox.test.ts`, `test/ui/prefsPane.test.ts` | Tab order, keyboard toggling of the Advanced options section, accessible names and descriptions read from Zotero's accessibility service, keyboard selection in the settings table.                                                                                                                                    |

## Changes made

1. **Fewer item reads.** Each update used to convert every cited item from the database again (about 150 conversions per citation insert in the benchmark document). The adapter now keeps what it read per item and reads an item again only when its type, creators or Extra field change. Items missing from the library are read from the document each time, which is cheap.
2. **One processor rebuild instead of two.** When Zotero itself re-registers all citations (a new engine, Document Preferences, Refresh in delayed mode), the adapter now works out the acronyms just before, by wrapping `Session.restoreProcessorState`. Previously it found the acronyms changed afterwards and rebuilt a second time. This is a fourth wrapped function, with the same fail-open handling.
3. **Chicago author-date webpage key.** A webpage by an organization with an acronym and a short site title in Extra printed "WHO (World Health Organization) (World Health Organization)". The engine now leaves `container-title-short` out of its private copy of such a webpage (new manifest field `webpageKeyVariable`), so the entry reads like any other webpage: "WHO (World Health Organization). 2023. “Title.” Site Name. URL." Organizations without an acronym, webpages with a publisher, and all other item types are unchanged.
4. **Screen reader description.** The "Not available for this style" hint was named in the checkbox's `aria-describedby` even while hidden, and hidden text named that way is still read out (confirmed with Zotero's accessibility service). It is now in the description only while it is shown.
5. **Keyboard access to the checkbox.** Zotero starts "Advanced options" collapsed and its header only reacts to clicks, so neither our checkbox nor Zotero's own advanced options can be reached from the keyboard. While our row is in the dialog, the header is a focusable button (`role="button"`, `aria-expanded`) that Enter and Space toggle through Zotero's own handler. This is undone when the plugin removes its row, and skipped if Zotero makes the header focusable itself. Worth reporting to Zotero.
6. **Settings pane descriptions.** The default-for-new-documents checkbox and the organizations table now have their explanatory text as accessible description.

## Speed

500 citations of 151 items, a third by ten organizations with acronyms, every seventh citation with two or three items, APA. Built in delayed mode, then measured with automatic updates. The two documents are measured alternately, and times are medians of three or four runs. Timings vary by about 15 percent between runs.

| Step                               | Setting off | On, before | On, after | Item reads on, before / after (off) |
| ---------------------------------- | ----------- | ---------- | --------- | ----------------------------------- |
| Open the document and refresh      | 1978 ms     | 2711 ms    | 2597 ms   | 2026 / 2026 (1876)                  |
| Refresh again                      | 2212 ms     | 3243 ms    | 3186 ms   | 2748 / 2598 (2598)                  |
| Insert one citation at the start   | 291 ms      | 299 ms     | 282 ms    | 158 / 8 (4)                         |
| Insert one citation at the end     | 270 ms      | 314 ms     | 273 ms    | 154 / 4 (4)                         |
| Turn the setting on (one document) |             | 4974 ms    | 3835 ms   | 2 rebuilds before, 1 after          |

"Before" and "off" come from separate runs (before: `git checkout` of `src/engine`, same test), so compare ratios rather than single numbers.

- A single insertion costs the same with the setting on as off, and the work the plugin adds no longer grows with the number of distinct items.
- A full refresh of an APA document is 30 to 45 percent slower with the setting on. The plugin's own work is not the cause: it is under 15 ms per command here (see the insert rows, which run the same code over the same document), and a refresh reads each item at most once more than with the setting off. The likely cause is that the APA variant tests `position="first"`, which switches citeproc-js into its position-tracking update mode (`CSL.Attributes["@position"]` in citeproc.js). Stock APA has no position test, so it runs without it. Chicago's styles already use position tests, so they should not see this. It is linear, not quadratic, and is the price of APA's first-mention rule.
- Zotero suggests delayed updates when an update takes over 5 seconds. None of these steps reached that.

## Decisions

**Delayed citation updates.** Introducers and acronyms are right after Refresh, also after a new session, and nothing reports an error on the way. Two things are left as they are:

- Turning the setting on or off in Document Preferences in delayed mode shows at the next Refresh. Zotero does exactly the same for its own options such as journal abbreviations (`Interface.setDocPrefs` returns early in delayed mode unless the style or note type changed). Forcing an update would need the adapter to misreport the old document data to Zotero, which is fragile, and would make delayed mode do the slow update the user turned it off to avoid.
- Citations inserted in delayed mode are previews formatted out of context, like Zotero's own. They may show the full name without "[WHO]", or the acronym, until Refresh. The same applies to the citation dialog's preview of an organization that the document does not mention yet.

**Custom style under an official ID (task 6).** Documented as a limit, no code check. If a user edits the installed APA or Chicago style without giving it a new ID, the plugin's variant, built from the official style, is used while the setting is on, and their edits do not show. No check of the installed file can tell a user's edit from an official update that is newer than the plugin's copy: comparing a hash or the `updated` date would either switch the feature off after every official style update or miss edits that keep the date. Zotero itself treats a style under an official ID as the official style: its repository check sends each installed style's ID and `updated` date and writes the newer official versions it gets back over the installed files (`Zotero.Schema`, `_handleRepositoryResponse`), so such edits are lost anyway. Users with an edited style keep it working by giving it a new ID (the plugin then leaves it alone) or by turning the setting off for that document.

## Still untested here

- Real Word (Windows, macOS), Google Docs (Chrome, Firefox) and LibreOffice, including that the `zotAcronym` setting survives saving and reopening, copy and paste of citations between documents, and footnotes moved by the word processor.
- How screen readers (NVDA, JAWS, VoiceOver, Orca) actually announce the checkbox, the header and the table. The tests read the same accessibility tree they use, but do not run them.
- Speed on slower machines and with Word's slower field access. The benchmark measures Zotero's side only; the stand-in document has no field access cost.
- `docs/ADDING_A_STYLE.md` does not yet describe the new `webpageKeyVariable` spec field.
