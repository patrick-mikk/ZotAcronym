# Manual test plan

The automated tests run ZotAcronym inside Zotero and drive Zotero's word processor code against a simulated document. They cannot open Word, LibreOffice or Google Docs, and they only see the interface on Linux. This plan covers the rest. One person with the right machines can do it in about an hour.

Use the xpi you are about to release, not a development build. Tick each box as you go and fill in the [results table](#results) at the end. When something differs from the expected text, write down exactly what you saw.

## Where to run what

Not every combination needs every step. "Full" means parts B to F. "Short" means B1 to B6 and C1.

| Word processor              | System  | Run   | Notes                                                    |
| --------------------------- | ------- | ----- | -------------------------------------------------------- |
| Microsoft Word              | Windows | Full  |                                                          |
| Microsoft Word              | macOS   | Short | Also do part A on this Mac                               |
| Google Docs in Chrome       | any     | Full  | Part E needs a second computer or profile without plugin |
| Google Docs in Firefox      | any     | Short | Needs the Zotero Connector for Firefox                   |
| LibreOffice Writer          | any     | Short |                                                          |
| (library interface, part A) | Windows | Once  | Light and dark                                           |
| (library interface, part A) | macOS   | Once  | Light and dark                                           |

## Setup (about 10 minutes, once per computer)

- [ ] Note the Zotero version (Help > About Zotero), the operating system, and the word processor version.
- [ ] Install the plugin with Tools > Plugins > gear menu > Install Plugin From File. Check that Tools > Plugins shows "ZotAcronym" with the release version and the blue "[A]" icon.
- [ ] Install or update Zotero's word processor plugin for the program you test (Zotero Settings > Cite > Word Processors), and for Google Docs the Zotero Connector in the browser.
- [ ] Create the test items below in My Library. Enter organizations in single-field mode (click the swap button next to the author name until there is one box). Give each item only the fields listed, so the expected text matches.

| Key | Item type | Author(s)                                                                  | Title                   | Date | Author Acronyms section                                                                           |
| --- | --------- | -------------------------------------------------------------------------- | ----------------------- | ---- | ------------------------------------------------------------------------------------------------- |
| A   | Report    | World Health Organization                                                  | Global Report on Health | 2020 | `WHO`                                                                                             |
| B   | Report    | World Health Organization                                                  | Second Report on Health | 2021 | `WHO`                                                                                             |
| C   | Report    | Centers for Disease Control and Prevention                                 | Surveillance Summary    | 2019 | `CDC`                                                                                             |
| D   | Report    | World Bank                                                                 | Development Report      | 2014 | leave empty                                                                                       |
| E   | Book      | Doe, John (two-field)                                                      | A Book                  | 2017 | (no section, no organization)                                                                     |
| F   | Report    | Centers for Disease Control and Prevention, then World Health Organization | Joint Report            | 2018 | `CDC` next to Centers for Disease Control and Prevention, `WHO` next to World Health Organization |

- [ ] After typing each acronym into the field next to the organization and pressing Enter, open the item's Extra field and check it holds a line such as `Author Acronym: World Health Organization = WHO`.
- [ ] Create the items in the order of the table. Once item A has `WHO`, the empty field of item B already shows `WHO` as a suggestion, and item D shows `WB`. Suggestions are not saved, so type the acronym or press Enter where the table asks for one, and leave item D's field alone (click elsewhere).

Expected text below is plain. Titles appear in italics in the document as usual, which does not count as a difference.

## A. Library interface, light and dark (about 10 minutes, once per system)

Switch the theme in Zotero Settings > General > Appearance and Language > Color Scheme. Do each check in Light and in Dark.

- [ ] **Item pane section.** Select item A. The item pane has an "Author Acronyms" section with the "[A]" icon in its header and in the side bar on the right, both drawn in the same colour as the other icons there. The section shows "World Health Organization" with `WHO` next to it. Name and acronym use the same colours and alignment as the rows of the Info section.
- [ ] Select item F. The section shows two lines, "Centers for Disease Control and Prevention" with `CDC` and "World Health Organization" with `WHO`, in that order. Long names wrap and stay readable.
- [ ] Add a person author to item F. The section still shows only the two organizations. Remove the person again.
- [ ] Collapse the section by clicking its header. The header shows `CDC, WHO`. Expand it again.
- [ ] Select items A and B together. The section is not shown.
- [ ] Select item E. There is no "Author Acronyms" section and no "[A]" button in the side bar.
- [ ] On item D, type `W=B` into the field next to World Bank and press Enter. A small window titled "Author acronym not saved" says that an acronym cannot contain “=”. Nothing is saved, and the field is empty again.
- [ ] **Suggestions.** Select item D. The empty field next to World Bank shows `WB` in purple italics, lighter than a saved acronym and not bold. In Dark it is still readable. Click into the field and click elsewhere, then press Escape in it. Item D's Extra field stays empty and the suggestion is still shown.
- [ ] Create a report by "Reuters". The field shows the grey "Add acronym…" text, since a one-word name gives no suggestion. Delete the report.
- [ ] Create another report by World Health Organization, with no acronym. Its field suggests `WHO`. Click into the field and press Enter without typing. `WHO` is saved in its Extra field and shown in bold.
- [ ] **One acronym in the library.** On item A, change `WHO` to `W.H.O.` and press Enter. A small window says "W.H.O. saved for 4 items by World Health Organization" (A, B, F and the new report). Check item B's Extra field. Change it back to `WHO`.
- [ ] Create a report by World Bank. Select item D, type `WB` in its field and press Enter. The window says "WB saved for 2 items by World Bank". Then clear the field and press Enter. The window says "Acronym removed from 2 items by World Bank", both Extra fields lose the line, and the field shows the `WB` suggestion again. Delete the extra World Bank report.
- [ ] On item D, add the organization author "World Bank Group". A second line appears in the section without selecting another item.
- [ ] **Settings pane.** Open Zotero Settings. The sidebar shows "ZotAcronym" with the "[A]" icon, drawn in the same colour as the other sidebar icons, and white when selected.
- [ ] The pane shows "Documents" with the ticked box "Use acronyms for organization authors in new documents", and "Acronyms in My Library" with a table. The table lists Centers for Disease Control and Prevention (CDC), World Health Organization (WHO), with sensible numbers in "Items" and "Missing". Alternate rows are striped, text is readable, and the selected row is highlighted.
- [ ] Create one more report by World Health Organization without an acronym. Within a second or two its "Missing" count goes up by one. Select the WHO row. The button reads "Add “WHO” to 1 item without an acronym". Click it. A status line confirms it, "Missing" goes back down, and the new item now has the acronym.
- [ ] In item B's Extra field (not the Author Acronyms section, which would change every item), change the line to `Author Acronym: World Health Organization = WHO-HQ`. A "Conflicting acronyms" section appears, naming World Health Organization with both acronyms and their item counts. Select item A, click its `WHO` field and press Enter without changing it. Item B has `WHO` again and the section disappears.
- [ ] **Document Preferences dialog** (open it from the word processor, see part B). The row "Use acronyms for organization authors" with its grey description sits under Advanced Options, aligned with "Store citation as bookmarks" or the other options there. Both are readable in Light and Dark.

Keyboard only, in either theme:

- [ ] In the item pane, reach an acronym field of the "Author Acronyms" section with Tab, type an acronym, press Enter to save. Escape while editing cancels. With a screen reader, the field is announced as "Acronym for" followed by the organization's name. On a field with a suggestion, the screen reader also reads the description, for example "Suggested acronym: WB, made from the initials of the name. Press Enter to use it."
- [ ] In the settings pane, Tab reaches the checkbox (Space toggles it), the table (arrow keys move the selection) and the add button (Space or Enter presses it).
- [ ] In Document Preferences, open Advanced Options with the keyboard, Tab to the acronym checkbox, toggle it with Space, and confirm with Enter.

## B. APA 7 in a new document (about 10 minutes)

Open Document Preferences from the word processor: in Word, the Zotero tab > Document Preferences. In LibreOffice, the Zotero toolbar's Document Preferences button. In Google Docs, the Zotero menu > Document Preferences.

- [ ] **B1.** Create a new, empty document. Add a first citation. In the Document Preferences dialog that Zotero shows for a new document, choose "APA Style 7th edition". Under Advanced Options the box "Use acronyms for organization authors" is already ticked (the default from the settings pane). Click OK, then cite item A. Expected: `(World Health Organization [WHO], 2020)`
- [ ] **B2.** On a new line, cite B. Expected: `(WHO, 2021)`
- [ ] **B3.** Cite A again. Expected: `(WHO, 2020)`
- [ ] **B4.** Cite D. Expected: `(World Bank, 2014)`
- [ ] **B5.** Cite C. Expected: `(Centers for Disease Control and Prevention [CDC], 2019)`
- [ ] **B6.** Add a bibliography. The WHO entries start with `World Health Organization. (2020).` and `World Health Organization. (2021).` The bibliography contains no "WHO" and no "CDC".
- [ ] **B7.** **Inserting before the introducer.** Put the cursor at the very start of the document and cite B there. Expected, from the top: `(World Health Organization [WHO], 2021)`, then `(WHO, 2020)` where B1 was, `(WHO, 2021)`, `(WHO, 2020)`, `(World Bank, 2014)`, `(Centers for Disease Control and Prevention [CDC], 2019)`.
- [ ] **B8.** **Several works in the first citation.** In a second new APA document with the box ticked, add one citation with E, A and B together. Expected: `(Doe, 2017; World Health Organization [WHO], 2020, 2021)`. Then cite A alone. Expected: `(WHO, 2020)`
- [ ] **B9.** **Several organizations on one item (known limit).** In the second document, cite F. Expected: `(Centers for Disease Control and Prevention [CDC] & World Health Organization [WHO], 2018)`, with WHO spelled out again because the item is introduced as a whole.
- [ ] **B10.** **Off and on.** In the first document, open Document Preferences, untick the box, click OK. Every citation shows full names, for example `(World Health Organization, 2021)` and `(Centers for Disease Control and Prevention, 2019)`. Tick it again and click OK. The text from B7 comes back.
- [ ] **B11.** Save, close and reopen the document, then Refresh. The citations are unchanged, and Document Preferences still shows the box ticked.
- [ ] **B12.** **Citation dialog preview (known limit).** While adding a WHO citation at the start of a document, note what the dialog's preview shows. After inserting, the document text must match the rules above even if the preview showed the other form.

## C. Chicago styles (about 10 minutes)

- [ ] **C1.** **Author-date.** In the first document, open Document Preferences and switch the style to "Chicago Manual of Style 18th edition (author-date)", box ticked, OK. Expected, from the top: `(WHO 2021)`, `(WHO 2020)`, `(WHO 2021)`, `(WHO 2020)`, `(World Bank 2014)`, `(CDC 2019)`. The bibliography holds entries starting `CDC (Centers for Disease Control and Prevention). 2019.`, `WHO (World Health Organization). 2020.`, `WHO (World Health Organization). 2021.` and `World Bank. 2014.`, filed in that order.
- [ ] **C2.** **A style without a variant.** In Document Preferences select "Modern Language Association 9th edition". The acronym box turns grey and "Not available for this style" appears below it. Click OK. Citations show full names, as normal MLA. Open the dialog again and select "APA Style 7th edition". The box is enabled and still ticked. Click OK and the text from B7 returns.
- [ ] **C3.** **Notes and bibliography.** Create a new document, choose "Chicago Manual of Style 18th edition (notes and bibliography)", box ticked, footnotes. Add one footnote citation each for A, A, B, D, D. Expected notes, in order:
  - `World Health Organization (WHO), Global Report on Health (2020).`
  - `WHO, Global Report on Health.`
  - `WHO, Second Report on Health (2021).`
  - `World Bank, Development Report (2014).`
  - `World Bank, Development Report.`

  The bibliography entries start with `World Health Organization. Global Report on Health. 2020.` and `World Health Organization. Second Report on Health. 2021.`, with no "WHO".

- [ ] **C4.** In the same document add a sixth note citing C and F together, in that order. Expected: `Centers for Disease Control and Prevention (CDC), Surveillance Summary (2019); CDC and WHO, Joint Report (2018).`
- [ ] **C5.** **Shortened notes.** Switch the style to "Chicago Manual of Style 18th edition (shortened notes and bibliography)". Expected notes 1 to 3: `World Health Organization (WHO), Global Report on Health.`, `WHO, Global Report on Health.`, `WHO, Second Report on Health.`

## D. Delayed citation updates (about 5 minutes)

- [ ] **D1.** In an APA document with the box ticked and the citations from part B, open Document Preferences and untick "Automatically update citations". OK.
- [ ] **D2.** At the start of the document cite C. Other citations are not updated yet. That is expected in this mode.
- [ ] **D3.** Click Refresh. Every citation now follows the rules: the new first citation reads `(Centers for Disease Control and Prevention [CDC], 2019)` and the old CDC citation further down reads `(CDC, 2019)`.
- [ ] **D4.** Tick "Automatically update citations" again.

## E. A co-author without the plugin (about 10 minutes)

Use a second computer, or a second Zotero profile, where ZotAcronym is not installed. For Google Docs, share the document with a second Google account that uses that Zotero.

- [ ] **E1.** Open the APA document from part B there and click Refresh. No error appears. Citations show full names, for example `(World Health Organization, 2021)`.
- [ ] **E2.** Open Document Preferences there. There is no acronym checkbox. Click OK without changes.
- [ ] **E3.** Add a citation of any item there, save and close.
- [ ] **E4.** Open the document again on the first computer, with the plugin, and Refresh. The acronyms return. The citation added on the second computer follows the rules too.
- [ ] **E5.** On a computer that has the plugin but not the test items, open the document and Refresh. The acronyms still appear, because they travel inside the document.

## F. Leftovers (about 5 minutes)

- [ ] In Tools > Plugins, disable ZotAcronym without restarting Zotero. The settings pane entry and the Author Acronyms section disappear. Refreshing an APA document gives full names and no error. Enable it again. Everything comes back without a restart.
- [ ] Optional, with a screen reader: the acronym checkbox in Document Preferences is announced with its description, and the settings table is announced as "Organizations with acronyms".

## Results

Write "pass", "fail" or "not run" in each cell, and the version numbers in the first column. Explain each failure below the table.

| Word processor and system | Zotero version | Setup | A light | A dark | A keyboard | B   | C   | D   | E   | F   | Tester and date |
| ------------------------- | -------------- | ----- | ------- | ------ | ---------- | --- | --- | --- | --- | --- | --------------- |
| Word, Windows             |                |       |         |        |            |     |     |     |     |     |                 |
| Word, macOS               |                |       |         |        |            |     |     |     |     |     |                 |
| Google Docs, Chrome       |                |       |         |        |            |     |     |     |     |     |                 |
| Google Docs, Firefox      |                |       |         |        |            |     |     |     |     |     |                 |
| LibreOffice               |                |       |         |        |            |     |     |     |     |     |                 |

Failures and notes:

-
