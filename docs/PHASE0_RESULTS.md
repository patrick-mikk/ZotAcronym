# Phase 0 results: feasibility test

Date: 3 December 2026. Tested on Zotero 10.0.8 for Linux, which bundles citeproc-js 1.4.61.

## Outcome

The planned design works. A prototype of the engine adapter produced correct APA 7 and Chicago 18 output through Zotero's real integration code, the code shared by Word, LibreOffice and Google Docs. The fallback design in the plan was not needed.

All 22 tests pass: 21 feasibility tests plus the plugin's startup test. The feasibility tests lived in `test/feasibility/`. Phase 2 replaced that prototype with the real engine adapter in `src/engine/`, and its tests moved to `test/engine/`.

## How it was tested

The tests load the plugin into Zotero, create library items with acronym lines in the Extra field, and drive Zotero's integration commands (add citation, add bibliography, refresh, document preferences) against an in-memory stand-in for a word processor document. The stand-in is adapted from the one in Zotero's own test suite.

The style variants are made by patching the APA and Chicago styles that ship with Zotero. Nothing in Zotero or its bundled styles is modified on disk.

## What was confirmed

| Question from the plan                                                                                  | Result                                                                                                                         |
| ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Does the engine's `<institution>` extension work in a standard style with Zotero's organization names?  | Yes                                                                                                                            |
| Do lists that mix people and organizations still format correctly?                                      | Yes                                                                                                                            |
| Are sorting and year suffixes right?                                                                    | Yes. APA keeps full-name order and suffixes. Chicago author-date files entries under the acronym                               |
| Does the introducer flag give correct first mention behaviour across several works by one organization? | Yes, including when a citation is inserted earlier in the document                                                             |
| Does the acronym line reach the citation data stored in the document?                                   | Yes. Citations keep working after the item is deleted from the library                                                         |
| Does a custom per-document setting survive saving?                                                      | Yes, in both of Zotero's document formats and through a simulated session. Real Word and Google Docs still need a manual check |

Also confirmed:

- Turning the setting on or off through Document Preferences reformats every citation and saves the choice in the document.
- With the setting off or missing, or with a style that has no variant, output is identical to standard Zotero.
- Without the plugin, a document with the setting on falls back to full names and nothing breaks. With the plugin back, a refresh restores the acronyms.
- The citation data saved in the document contains the acronym line and none of the plugin's internal markers.
- Output is the same in the format Word uses (RTF) and the one Google Docs uses (HTML).

## Sample output

APA 7, with a second WHO work cited later:

```
(World Health Organization [WHO], 2020)
(WHO, 2020)
(WHO, 2021)
```

APA 7, several works in the introducing citation:

```
(Doe, 2017; World Health Organization [WHO], 2020, 2021)
(WHO, 2020)
```

Chicago 18 author-date, citations then reference list:

```
(WHO 2020)
(CDC and WHO 2018)
(World Bank 2014)

CDC (Centers for Disease Control and Prevention) and WHO (World Health Organization). 2018. Joint Report.
Doe, John. 2017. A Book.
WHO (World Health Organization). 2020. Global Report on Health.
World Bank. 2014. Development Report.
```

Chicago 18 notes, using the proposed behaviour that still needs a decision:

```
1. World Health Organization (WHO), Global Report on Health (2020).
2. WHO, Second Report on Health (2021).
3. WHO, Global Report on Health.

Bibliography: World Health Organization. Global Report on Health. 2020.
```

## What changed in the design

The tests led to five changes, all now reflected in `PLUGIN_PLAN.md`.

1. **Introducers are per citation, not per item.** Flagging only the first cited item split a multi-work citation into "(World Health Organization [WHO], 2020; WHO, 2021)". Flagging every work by that organization in the introducing citation gives the correct grouped form.
2. **The plugin must refresh older citations when the introduction moves.** The engine does not do it. Marking them for refresh in Zotero's update step works.
3. **The introducer flag goes on the engine's private copy of an item.** Setting it on Zotero's item data would have written it into the document.
4. **Chicago's bibliography form comes from the plugin, not the style file.** Parentheses written into the style also appeared around organizations without an acronym, as "(World Bank)".
5. **The document setting is stored as "on" or "off".** Zotero's older document format drops false values.

## Known limits found

- An item with several organization authors is introduced as a whole. If one was introduced earlier, it is spelled out again, as in "(Centers for Disease Control and Prevention [CDC] & World Health Organization [WHO], 2018)" after WHO was already introduced.

## Not covered by this test

These need the real applications or later phases.

- Real Microsoft Word and Google Docs. The shared Zotero code path is tested, the applications themselves are not.
- The checkbox inside the real Document Preferences dialog. The test supplies the dialog's answer from code.
- Zotero's delayed citation update mode.
- Large documents and speed.
- Chicago's shortened notes style. Only the full notes style was patched.
- The prototype patches styles with text replacement. The real build needs the XML patch script described in the plan.
