# ZotAcronym

A Zotero plugin that cites organization authors by their acronym in Word, LibreOffice and Google Docs, following the rules of the citation style you use.

APA 7, first citation and later ones:

```
(World Health Organization [WHO], 2020)
(WHO, 2020)
(WHO, 2021)
```

Chicago 18 author-date uses the acronym in every citation and spells it out in the reference list:

```
(WHO 2020)

WHO (World Health Organization). 2020. Global Report on Health.
```

You switch it on or off for each document. Documents stay readable for co-authors who do not have the plugin.

> **Status: pre-release.** Please read [Status](#status) before relying on it for real work.

## Contents

- [Requirements](#requirements)
- [Install](#install)
- [Give an organization an acronym](#give-an-organization-an-acronym)
- [Turn it on for a document](#turn-it-on-for-a-document)
- [The settings pane](#the-settings-pane)
- [Supported styles](#supported-styles)
- [Co-authors without the plugin](#co-authors-without-the-plugin)
- [Known limits](#known-limits)
- [Troubleshooting](#troubleshooting)
- [Status](#status)
- [Development](#development)
- [Licence](#licence)

## Requirements

- Zotero 8 or later, on Windows, macOS or Linux.
- One of Zotero's word processor integrations: Microsoft Word, LibreOffice, or Google Docs through the Zotero Connector.

## Install

1. Open the [Releases page](https://github.com/patrick-mikk/ZotAcronym/releases) and download `zotacronym.xpi` from the newest release. In Firefox, right-click the link and choose "Save Link As", otherwise Firefox tries to install it as a browser add-on.
2. In Zotero, open **Tools > Plugins**.
3. Click the gear menu and choose **Install Plugin From File**, then pick the downloaded file.

Zotero checks for new versions of the plugin by itself, the same way it does for other plugins. To remove the plugin, use **Tools > Plugins** again. The acronyms you entered stay in your items (see below) and do no harm without the plugin.

## Give an organization an acronym

An organization author is a creator entered in Zotero's single-field mode (one box for the name, not separate last and first names). For any item with at least one such author, the item pane has an **Author Acronyms** section, which you can also reach with the **[A]** button in the pane's side bar.

![Author Acronyms section in the item pane](docs/images/item-pane.png)

- The section lists each organization author by name, in the order of the authors, with its own acronym field next to it. People among the authors are not listed, because only organizations get acronyms.
- Click the field next to an organization, type the acronym, for example `WHO`, and press Enter or click elsewhere to save it. Escape cancels the edit. Clear the field to remove that organization's acronym.
- When an organization has no acronym on the item, its empty field shows a suggestion in grey italics. The suggestion is the acronym the organization already has on other items in the library. If it has none yet, the plugin looks the name up in its built-in table of well-known organizations (see [Suggested acronyms](#suggested-acronyms)), and otherwise uses the initials of the name without joining words such as "of", "and" or "de". Press Enter in the empty field to use the suggestion, or type your own. Nothing is saved until you do, and names of one word get no suggestion.
- The section is hidden while several items are selected, and read-only in libraries you cannot edit.

### One acronym per organization in a library

An organization has one acronym in a library. When you set, change or clear an acronym in the section, the change is made on every item in the same library that has that organization as an author, and a small window tells you how many items changed. Items in the trash and items in other libraries (My Library and each group library) are left alone. Acronyms can still differ when Extra lines were imported or typed by hand. The settings pane lists such conflicts, and pressing Enter on an organization's acronym in the section gives all its items that acronym.

### Suggested acronyms

For well-known organizations the section can suggest the acronym they actually use, so "United Nations Children's Fund" gives UNICEF and "Centers for Disease Control and Prevention" gives CDC, rather than plain initials. These smart suggestions come from a table of about 4,700 organizations that ships with the plugin. Nothing is looked up online.

The table is built from [Wikidata](https://www.wikidata.org), whose data is free to reuse under [CC0](https://creativecommons.org/publicdomain/zero/1.0/), plus a short list of corrections kept by hand. It covers international and UN bodies, government agencies and departments, central banks, charities and NGOs, professional and medical associations, standards bodies, research institutes and statistical offices. Names match regardless of capitals, accents, punctuation, "&" or "and", and a leading "The". British and American spellings match only when Wikidata lists both.

A suggestion is only a starting point. Check it before you save it.

If an organization is missing or has the wrong acronym, please [open an issue](https://github.com/patrick-mikk/ZotAcronym/issues) with its full name, the acronym it uses, and a link to where it uses it. Fixing the entry on Wikidata helps too, and reaches the plugin the next time the table is rebuilt.

### Where the acronym is stored

The plugin writes one line per organization into the item's **Extra** field:

```
Author Acronym: World Health Organization = WHO
```

You do not need to type this line yourself, but you can, for example to import many items at once. The label is not case-sensitive. The organization name must match the author name exactly. Because it is an ordinary Extra line, it syncs with your library and group libraries, and Zotero copies it into the citation data saved in each document.

## Turn it on for a document

In Word, LibreOffice or Google Docs, open Zotero's **Document Preferences**. Under **Advanced Options** there is a checkbox **Use acronyms for organization authors**. Tick it and click OK, and Zotero refreshes the citations.

![Document Preferences with the acronym checkbox under Advanced Options](docs/images/document-preferences.png)

- The choice is saved in the document, so each document can differ.
- If the selected style is not supported, the checkbox is greyed out with the note "Not available for this style". It keeps its value, so switching back to a supported style restores your choice.
- When you set up a new document, the checkbox starts with the default from the settings pane. Documents that existed before you installed the plugin start with it off.

## The settings pane

Open **Edit > Settings** (on macOS, **Zotero > Settings**) and choose **ZotAcronym** in the list on the left.

![ZotAcronym settings pane](docs/images/settings.png)

- **Documents.** "Use acronyms for organization authors in new documents" sets the default for the checkbox in new documents. It is on when you install the plugin.
- **Acronyms in My Library.** A table of every organization that has an acronym on at least one item in My Library. "Items" counts the items that have the acronym, "Missing" counts the items by that organization without one. Group libraries are not listed here yet, although the item pane section works in them.
- **Add acronym to items without one.** Select an organization in the table and click the button, which reads for example "Add “WHO” to 3 items without an acronym". Items that already have an acronym for that organization are left alone. Such items appear when you add new items by the organization, since new items do not get an acronym on their own.
- **Conflicting acronyms.** This section appears when one organization has different acronyms on different items, for example WB on some and IBRD on others, which can happen with imported or hand-written Extra lines. Fix it by opening any item by that organization, entering the acronym you want in its Author Acronyms section and pressing Enter. The add button uses the acronym found on the most items. Within one document, the plugin uses the acronym of the first cited item that has one for that organization, so a conflict never shows two acronyms in the same document.

## Supported styles

| Style                                                            | Citations                                                                                            | Reference list or bibliography                                   |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| APA Style 7th edition                                            | "(World Health Organization [WHO], 2020)" the first time, "(WHO, 2020)" after that                   | Full name                                                        |
| Chicago 18th edition (author-date)                               | "(WHO 2020)" every time                                                                              | "WHO (World Health Organization). 2020." filed under the acronym |
| Chicago 18th edition (notes and bibliography)                    | "World Health Organization (WHO), Global Report on Health (2020)." in the first note, "WHO" after it | Full name                                                        |
| Chicago 18th edition (shortened notes and bibliography)          | "World Health Organization (WHO), Global Report on Health." in the first note, "WHO" after it        | Full name                                                        |
| Surveillance & Society (Chicago author-date, colon before pages) | "(WHO 2020)" every time, "(WHO 2020: 200)" with a page                                               | "WHO (World Health Organization). 2020." filed under the acronym |

Organizations without an acronym, and people, are cited exactly as before. With the checkbox off, or with any other style, Zotero's normal output is used.

The Surveillance & Society style is not in Zotero's style repository yet. To use it, install its file in Zotero with the + button under Settings > Cite > Styles. The plugin recognizes it by its style ID, `http://www.zotero.org/styles/surveillance-and-society-colon`.

In APA the full name is spelled out once per organization, not once per work. If the first citation of WHO cites two WHO reports together, it reads "(World Health Organization [WHO], 2020, 2021)", and every later WHO citation uses "WHO". If you later insert a citation earlier in the document, the introduction moves there.

More styles can be added without changing the plugin's core. Each supported style is a variant of the official style file, generated by a small build script. [docs/ADDING_A_STYLE.md](docs/ADDING_A_STYLE.md) explains how. Requests for styles are welcome as issues.

## Co-authors without the plugin

The document keeps the standard style, for example APA Style 7th edition, and stores the setting as an extra entry that Zotero carries along unchanged.

- A co-author without the plugin can open, edit and refresh the document as usual. Their refresh shows full names instead of acronyms. Nothing breaks.
- The next time someone with the plugin refreshes, the acronyms come back.
- A co-author with the plugin sees the acronyms even for items that are not in their own library, because the acronym travels inside the document's citation data.

Zotero's web library, the mobile apps and ZoteroBib do not run plugins, so they always show full names.

## Known limits

- **Organizations only.** Personal names never get acronyms.
- **Items with several organization authors are introduced as a whole.** In APA, if CDC and WHO wrote a report together and WHO was already introduced earlier, the first citation of that report still reads "(Centers for Disease Control and Prevention [CDC] & World Health Organization [WHO], 2018)".
- **Chicago notes behaviour is a convention chosen by the plugin.** The author-date behaviour follows published guides to the Chicago Manual. For the two notes styles the plugin spells the organization out in the first note that cites it and uses the acronym in later notes. That is a reasonable reading, not a rule quoted from the Manual. If your publisher wants something else, please open an issue.
- **Delayed citation updates.** If "Automatically update citations" is off in Document Preferences, changes to which citation introduces an acronym appear only when you click Refresh.
- **The preview in the citation dialog may show the other form.** While you add a citation, the dialog's preview can show "WHO" where the document will show the full name, or the reverse. The inserted citation is correct after the update.
- **A modified copy of a supported style is replaced while the checkbox is on.** The plugin picks its variant by the style's ID. If you installed your own edited APA or Chicago style under the official ID, the plugin's variant is used instead of it while acronyms are on. Turn the checkbox off to use your own file.
- **One acronym per organization in a document.** See the conflicts note in [The settings pane](#the-settings-pane).

## Troubleshooting

If citations do not change as expected:

1. Check that the item's author is in single-field mode and that the **Author Acronyms** section shows the acronym next to that organization.
2. Check that the document's style is one of the [supported styles](#supported-styles) and that the checkbox in Document Preferences is ticked.
3. Click **Refresh** in the word processor's Zotero toolbar.

If that does not help, send a debug log:

1. In Zotero, choose **Help > Debug Output Logging > Enable**.
2. Do the thing that goes wrong, for example refresh the document.
3. Choose **Help > Debug Output Logging > Submit Output**. Zotero shows a Debug ID such as `D123456789`.

Then [open an issue](https://github.com/patrick-mikk/ZotAcronym/issues) with the Debug ID, your Zotero version, the word processor, the citation style, and what you expected to see. Lines from this plugin in the log start with `ZotAcronym`.

If the plugin's own code fails while formatting, it logs the error and lets Zotero format the document normally, so your document keeps working with full names.

## Status

This is a pre-release. Please keep a backup of important documents and report anything odd.

What has been checked:

- The automated tests run inside Zotero 10 and have also been run in the current Zotero beta. They cover the acronym data, the citation output for the four APA and Chicago styles in both of Zotero's output formats (the one Word and LibreOffice use and the one Google Docs uses), the Surveillance & Society style in plain text, the Document Preferences checkbox, the item pane section and the settings pane.
- The interface has been viewed in light and dark mode, on Linux only.

What has not been checked yet:

- Real Microsoft Word, LibreOffice and Google Docs documents have not been tested by hand. The tests drive the same Zotero code these programs use, but not the programs themselves.
- The interface has not been viewed on Windows or macOS.
- Zotero 8 and 9 are accepted by the plugin but have not been tested.

The manual test plan for the first release is in [docs/MANUAL_TESTS.md](docs/MANUAL_TESTS.md).

## Development

This project is built from [zotero-plugin-template](https://github.com/windingwind/zotero-plugin-template) and uses [zotero-plugin-scaffold](https://github.com/northword/zotero-plugin-scaffold). You need Node.js, npm and a copy of Zotero.

```bash
npm install
cp .env.example .env    # then fill in the path to Zotero and a development profile
npm start               # starts Zotero with the plugin loaded and reloads on changes
npm run build           # builds .scaffold/build/zotacronym.xpi and type-checks
npm run lint:check      # formatting and lint rules
npm run styles:check    # checks the generated style variants are up to date
npm test                # runs the tests inside Zotero (use xvfb-run -a npm test without a display)
```

| Path          | Contents                                                                                                  |
| ------------- | --------------------------------------------------------------------------------------------------------- |
| `addon/`      | Static plugin files: manifest, bootstrap entry point, default preferences, locale strings, settings pane  |
| `src/`        | TypeScript source. `data/` reads and writes acronyms, `engine/` changes citations, `ui/` is the interface |
| `styles-src/` | Pinned official styles and the script that builds the variants in `addon/content/styles/`                 |
| `scripts/`    | The script that rebuilds the known acronyms table in `addon/content/data/` from Wikidata                  |
| `test/`       | Tests that run inside Zotero                                                                              |
| `docs/`       | Plans, design notes, release steps and the manual test plan                                               |

Further reading:

- [Adding a citation style](docs/ADDING_A_STYLE.md)
- [Updating the known acronyms table](docs/KNOWN_ACRONYMS.md)
- [Releasing](docs/RELEASING.md)
- [Manual test plan](docs/MANUAL_TESTS.md)
- [Plugin build plan](docs/PLUGIN_PLAN.md)
- [Feasibility test results](docs/PHASE0_RESULTS.md)
- [What CSL would need for this to work everywhere](docs/CSL_ASSESSMENT.md)

## Licence

The plugin is licensed under the [GNU Affero General Public License v3.0 or later](LICENSE), the same licence as Zotero and the plugin template.

The style variants in `addon/content/styles/` are adaptations of the official APA and Chicago styles from the [CSL style repository](https://github.com/citation-style-language/styles), and of the Surveillance & Society style, a variant of Chicago author-date that is not in that repository yet. Like the originals, they are licensed under [Creative Commons Attribution-ShareAlike 3.0](https://creativecommons.org/licenses/by-sa/3.0/), and each keeps its original authors and licence notice. They use an extension of Zotero's citation engine, so they are not standard CSL and are not meant to be installed as ordinary styles. See [styles-src/README.md](styles-src/README.md).

The known acronyms table in `addon/content/data/known-acronyms.json` is drawn from [Wikidata](https://www.wikidata.org), which is available under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Thanks to the Wikidata community for it.
