# Plugin directory listing

> **DRAFT. Nothing has been submitted anywhere.** Check the current state of each route again before using it, since this changes often.

## What we found (checked 4 December 2026)

- **There is no official Zotero plugin directory to submit to yet.** Zotero's [plugins page](https://www.zotero.org/support/plugins) says Zotero does not currently provide a list of available plugins, that an official plugin directory is planned, and that plugins are usually announced and discussed in the Zotero Forums. It describes no submission process. We could not find any official submission form, required fields or review rules, so this file does not invent any.
- **The Zotero Forums are the route Zotero itself points to.** The draft announcement is in [FORUM_POST.md](FORUM_POST.md).
- **Community lists exist.** They are not run by Zotero, and their status changes.
  - [zotero-chinese/zotero-plugins](https://github.com/zotero-chinese/zotero-plugins), the "Zotero Plugin Store" announced in the forums. Its page says it accepts submissions through a GitHub issue or a pull request, but the repository description also says maintenance is suspended. The two statements conflict, so check before submitting.
  - [zoteroplugins.org](https://zoteroplugins.org/), a hobby project that lists plugins with compatibility and a code-based security grade. According to its forum thread it collects plugins itself and lets developers reply on each plugin's page through an "I'm the developer" link. We found no submission form.

How sure we are: fairly sure that no official process exists today, since the official page says so directly. Less sure about the community lists, whose rules we only read from their own pages and forum posts, and which may have changed.

## When the official directory opens

Read its instructions first. The facts below are what any listing is likely to ask for, kept in one place so they can be copied.

| Field                  | Value                                                                                                                                                                                                                                                                                 |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Name                   | ZotAcronym                                                                                                                                                                                                                                                                            |
| Plugin ID              | `zotacronym@patrick-mikk.github.io`                                                                                                                                                                                                                                                   |
| Repository             | https://github.com/patrick-mikk/ZotAcronym                                                                                                                                                                                                                                            |
| Downloads              | https://github.com/patrick-mikk/ZotAcronym/releases                                                                                                                                                                                                                                   |
| Update manifest        | https://github.com/patrick-mikk/ZotAcronym/releases/download/release/update.json (beta channel: `update-beta.json`)                                                                                                                                                                   |
| Zotero versions        | 8.0 to 11.\* as declared in the manifest. Tested automatically in Zotero 10 and the beta. Zotero 8 and 9 not tested                                                                                                                                                                   |
| Licence                | AGPL-3.0-or-later. Bundled style variants CC BY-SA 3.0                                                                                                                                                                                                                                |
| Short description      | Cites organization authors by their acronym, such as WHO for World Health Organization, in Word, LibreOffice and Google Docs, following each citation style's own rules.                                                                                                              |
| Longer description     | Adds an "Author acronym" row to the item pane and a per-document checkbox in Document Preferences. Supports APA 7 and Chicago 18 (author-date, notes, shortened notes), with more styles to come. Documents keep the standard style, so co-authors without the plugin see full names. |
| Categories (suggested) | Citing, word processor integration                                                                                                                                                                                                                                                    |
| Icon                   | `addon/content/icons/icon-96.png` (source `icon.svg`)                                                                                                                                                                                                                                 |
| Screenshots            | `docs/images/document-preferences.png`, `docs/images/item-pane.png`, `docs/images/settings.png` (taken on Linux)                                                                                                                                                                      |
| Support                | https://github.com/patrick-mikk/ZotAcronym/issues                                                                                                                                                                                                                                     |

## Draft for the zotero-chinese list

Only if that list is accepting submissions again. Its instructions ask for an issue with the repository URL, a short description, a release or download link and the supported Zotero versions, or a pull request that adds an entry to `src/plugins.ts`, in order of repository name, with `repo`, `tags`, `releases` and `discoverReleases: true`. An empty `releases` array lets it find the latest stable release by itself, so add the entry only after a normal (non-beta) release exists. We have not checked which `tags` values that file allows. Pick them from the existing entries.

Issue text:

```
Repository: https://github.com/patrick-mikk/ZotAcronym
Description: Cites organization authors by their acronym (for example WHO for World Health Organization) in Word, LibreOffice and Google Docs citations, following each style's rules. APA 7 and Chicago 18 for now.
Releases: https://github.com/patrick-mikk/ZotAcronym/releases
Supported Zotero versions: 8 to 11 (tested on 10)
```
