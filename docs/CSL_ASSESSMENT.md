# ZotAcronym supplementary plan: what CSL would need for this to work everywhere

Status: assessment, 3 December 2026. Companion to `PLUGIN_PLAN.md`.

CSL (Citation Style Language) is the standard that citation styles are written in. Zotero, Mendeley, Pandoc and others all read the same style files. "Working universally" means the feature needs no plugin and behaves the same in every one of those tools.

## 1. Bottom line

The design work is largely done already, but it has been sitting unreleased for over four years. The obstacle is adoption across several independent projects, not a missing idea. Our plugin does not depend on any of it, and it would be the strongest argument for restarting it.

## 2. Where CSL stands today

I checked the official CSL schema repository directly.

- **Current release, CSL 1.0.2.** A name can have a family name, a given name, particles, a suffix, or a single "literal" string for organizations. There is no short form for an organization. The main branch was last changed in January 2023.
- **Unreleased CSL 1.1 draft.** A `v1.1` branch, last changed in June 2022, already contains most of what we need:
  - Name data gains `institution` and `institution-short` (the draft's own example is "National Institutes of Health" and "NIH").
  - `form="short"` on a name is defined to use `institution-short` for organizations.
  - A new `form-subsequent` attribute chooses the form for later appearances of a name.
  - Name parts `institution` and `institution-short` can be formatted separately, which is how a style would add the brackets in "[WHO]".
  - An `if-institution-short` condition and a way to format personal and institutional names differently.
- **citeproc-js**, the engine inside Zotero, has its own older, non-standard version of this (the `<institution>` element our plugin uses).
- **Zotero** has no field for an organization's short name.

I could not query the CSL issue tracker from this session, so I have not confirmed the current discussion status or who is active on it. A Zotero forum reply from July 2026 says support "likely won't be for sometime".

## 3. Gaps between the 1.1 draft and what APA and Chicago need

These are the points a proposal would have to settle.

1. **Long and short together at first mention.** APA needs "World Health Organization [WHO]" once, then "WHO". The draft has the parts for this but no written rule for when both appear together.
2. **What "subsequent" means.** It must be per organization across the whole document, in citation order, and not per source. The specification needs to say so, and say what happens with footnotes, with the bibliography, and when a new earlier citation changes which mention is first.
3. **Sorting and year suffixes.** APA files the entry under the full name. Chicago author-date files it under the acronym. Styles need a way to choose the sort form, and 2020a and 2020b must be assigned consistently whichever form is displayed.
4. **Bibliography lead form.** Chicago's "WHO (World Health Organization)" needs short-then-long with punctuation.
5. **Narrative citations.** "The World Health Organization (WHO, 2020)" needs defined behaviour.
6. **The on and off switch.** CSL has no concept of a user option on a style. The simplest answer is to leave it to the app. When the user unticks the box, the app withholds the short names and the style falls back to full names. That needs no change to CSL.
7. **Existing data.** Guidance for moving organization names from today's `literal` to `institution`.

## 4. Work needed, by project

| Work                        | Owner                     | What it involves                                                                                                                                                                                           |
| --------------------------- | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A. Specification and schema | CSL project               | Settle the gaps above, write the specification text, add test cases to the shared CSL test suite, release 1.1                                                                                              |
| B. Citation engines         | Each engine's maintainers | Implement the new rules in citeproc-js (Zotero), Pandoc's citeproc, citeproc-rs, citeproc-ruby, citeproc-py and citation.js. Each is a separate codebase                                                   |
| C. Zotero data and apps     | Zotero team               | A short-name field for organization creators in the data model, sync, web library, mobile apps and import and export. BibLaTeX already has an equivalent field, `shortauthor`, which gives a ready mapping |
| D. Official styles          | CSL style maintainers     | Update APA and Chicago. The style repository currently holds one version of each style, so 1.1 styles need a way to coexist with 1.0 styles until apps catch up                                            |
| E. Other apps               | Their vendors             | Mendeley, Paperpile, Papers and others pick it up only when they update their engine                                                                                                                       |

## 5. Effort and likelihood

- **Our own effort is modest.** A written proposal, test cases, and possibly code contributions to citeproc-js. Weeks of part-time work spread over a long discussion.
- **The timeline is set by others.** Every row in the table needs a different group to agree and ship. CSL 1.1 has been pending since at least 2022. A realistic expectation is years, with no guarantee.
- **Zotero could move sooner on its own.** Its engine already has the capability. What is missing is a data field and a decision to ship styles that use a non-standard extension, which the official style repository does not accept. I would not count on this.

## 6. Recommended sequence

1. **Build the plugin first.** A working implementation turns an abstract request into something maintainers can try.
2. **After APA works (plugin Phase 2), post to the CSL discussion forum** with a demo, the list of gaps in section 3, and an offer to write the specification text and test cases.
3. **Donate our golden tests** to the CSL test suite in its fixture format. Our expected outputs for APA and Chicago are exactly what an engine needs to prove it implements the rule.
4. **Ask Zotero for the data field** as a separate, smaller request, pointing to the 1.1 draft and to BibLaTeX's `shortauthor`.
5. **Keep the plugin forward compatible.** Internally it uses the draft's names, `institution` and `institution-short`. When native support arrives, the plugin can offer a one-click migration from the Extra line to the real field and then retire.

## 7. What this means for the plugin

Nothing blocks it. The plugin works on today's Zotero with no upstream changes. The only cost of the standard being unfinished is that the feature stays plugin-only, so collaborators need the plugin installed to see acronyms.
