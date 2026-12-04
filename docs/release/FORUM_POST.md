# Zotero Forums announcement

> **DRAFT. Not posted.** Post it only after the first beta is published on GitHub and the download link below works. Replace `0.1.0-beta.1` if the version differs, and update the "tested" paragraph with the results of [MANUAL_TESTS.md](../MANUAL_TESTS.md).

Where: [forums.zotero.org](https://forums.zotero.org/), as a new discussion. Recent plugin announcements there use titles starting with "[New Plugin]".

---

**Title:** [New Plugin] ZotAcronym: acronyms for organization authors in Word, LibreOffice and Google Docs (beta)

**Body:**

Hello all,

I have released a first beta of ZotAcronym, a plugin for Zotero 8 and later that cites organization authors by their acronym in Word, LibreOffice and Google Docs.

With APA 7 the first citation of an organization reads "(World Health Organization [WHO], 2020)" and later ones read "(WHO, 2020)". With Chicago 18 author-date every citation reads "(WHO 2020)" and the reference list entry starts "WHO (World Health Organization). 2020." The Chicago notes styles spell the name out in the first note and use the acronym afterwards.

How it works:

- You give an item's organization author an acronym in a new "Author acronym" row in the item pane. It is saved as a line in the Extra field, so it syncs and works in group libraries.
- Each document has its own on and off switch, a checkbox under Advanced Options in Document Preferences.
- The document keeps the standard APA or Chicago style. A co-author without the plugin simply sees full names, and nothing breaks.

Supported styles for now are APA 7th edition and the three Chicago 18th edition styles (author-date, notes and bibliography, shortened notes). More styles can be added, and I would like to hear which ones you need.

This is a beta. The automated tests run inside Zotero, but it has not yet been tried by many people in real Word and Google Docs documents, so please keep backups and tell me what you find.

Download and instructions: https://github.com/patrick-mikk/ZotAcronym/releases
Read me, including known limits: https://github.com/patrick-mikk/ZotAcronym#readme
Bug reports: https://github.com/patrick-mikk/ZotAcronym/issues, or reply here with a Debug ID.

Background: CSL, the language citation styles are written in, has no standard way to give an organization a short name yet. The plugin uses an extension in Zotero's citation engine. Notes on what a standard solution would need are in the repository, in docs/CSL_ASSESSMENT.md.

Thanks for trying it.
