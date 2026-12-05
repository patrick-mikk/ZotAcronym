# Changelog

All notable changes to ZotAcronym are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and version numbers follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.1.0]

First public version, released first as a beta for testing.

### Added

- Acronyms for organization authors in Word, LibreOffice and Google Docs citations, through Zotero's own word processor integration.
- Style variants for APA 7th edition and for Chicago 18th edition author-date, notes and bibliography, and shortened notes and bibliography.
- A style variant for Surveillance & Society (Chicago author-date with a colon before page numbers). It gives the same acronym output as Chicago author-date, for example "(WHO 2020: 200)". The style is not in Zotero's style repository yet, so it has to be installed from its file.
- APA 7: the full name with the acronym in brackets at the first citation of each organization, for example "(World Health Organization [WHO], 2020)", and the acronym after that.
- Chicago author-date: the acronym in every citation, and "WHO (World Health Organization)" in the reference list, filed under the acronym.
- Chicago notes styles: the full name with the acronym in the first note that cites the organization, and the acronym in later notes. The bibliography keeps full names. This is a convention chosen by the plugin.
- "Use acronyms for organization authors" checkbox in Document Preferences, under Advanced Options, saved in each document. It is greyed out for styles without a variant.
- "Author Acronyms" section in the item pane for items with an organization author. It lists each organization author by name with its own acronym field, so it is clear which author an acronym belongs to. Acronyms are stored as an `Author Acronym: Organization = ACRONYM` line in the Extra field.
- Settings pane with the default for new documents, a table of the organizations with acronyms in My Library, an action that adds an organization's acronym to its items without one, and a list of conflicting acronyms.
- Documents keep the standard style, so co-authors without the plugin see full names and nothing breaks.
- If the plugin's code fails while formatting, Zotero's normal output is used instead.
- One acronym per organization in a library. Setting, changing or clearing an acronym in the Author Acronyms section changes every item in the same library by that organization, in one step, and a small window says how many items changed. Items in the trash and in other libraries are left alone. Pressing Enter on an unchanged acronym settles a conflict by giving all the organization's items that acronym.
- A built-in table of about 4,700 organizations and the acronyms they use, for smart suggestions in the item pane. For example, "United Nations Children's Fund" gives UNICEF and "Organisation for Economic Co-operation and Development" gives OECD. The table comes from Wikidata (CC0) with a few corrections by hand and ships with the plugin, so no lookup goes online.
- Suggested acronyms in the Author Acronyms section. When an organization has no acronym on the item, its empty field shows a suggestion in grey italics: the acronym the organization already has elsewhere in the library, then a known acronym from the built-in table, or else the initials of its name without joining words such as "of", "and" or "de". Press Enter in the field to use it. Nothing is saved until you do. Screen readers announce the suggestion as the field's description.

### Known limits

- An item with several organization authors is introduced as a whole.
- With delayed citation updates, changes to which citation introduces an acronym appear at the next Refresh.
- The preview in the citation dialog may show the other form of the name.
- A modified style installed under the ID of a supported official style is replaced by the plugin's variant while the checkbox is on.
- Not yet tested by hand in Microsoft Word, LibreOffice or Google Docs. The interface has only been viewed on Linux.

[Unreleased]: https://github.com/patrick-mikk/ZotAcronym/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/patrick-mikk/ZotAcronym/releases/tag/v0.1.0
