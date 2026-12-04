# ZotAcronym

Zotero plugin that uses acronyms for organization authors in Word and Google Docs citations, following each citation style's own rules. Starts with APA 7 and Chicago 18.

For example, in APA 7 the first citation reads "(World Health Organization [WHO], 2020)" and later ones read "(WHO, 2020)". You turn it on or off per document with a checkbox in Zotero's document preferences.

## Status

Early development. The acronym data layer, the style variants for APA 7 and Chicago author-date and the citation engine adapter are built and tested inside Zotero. The interface (Document Preferences checkbox, item pane row, settings pane) and the Chicago 18 notes styles are built too. Nothing has been checked by hand in Microsoft Word or Google Docs yet, and the interface has only been viewed on Linux.

- [Plugin build plan](docs/PLUGIN_PLAN.md)
- [Feasibility test results](docs/PHASE0_RESULTS.md)
- [What CSL would need for this to work everywhere](docs/CSL_ASSESSMENT.md)

## Requirements

- Zotero 8 or later
- The Zotero Word, LibreOffice or Google Docs integration

## Development

This project is built from [zotero-plugin-template](https://github.com/windingwind/zotero-plugin-template) and uses [zotero-plugin-scaffold](https://github.com/northword/zotero-plugin-scaffold).

Install the dependencies.

```bash
npm install
```

Copy `.env.example` to `.env` and fill in the path to your Zotero binary and a development profile. Then start Zotero with the plugin loaded and hot reload on.

```bash
npm start
```

Build the plugin and type-check it. The installable `.xpi` file lands in `.scaffold/build`.

```bash
npm run build
```

Check formatting and lint rules.

```bash
npm run lint:check
```

Run the tests inside Zotero. This uses the Zotero binary from `.env`.

```bash
npm test
```

On Linux without a display, run them under a virtual one.

```bash
xvfb-run -a npm test
```

### Layout

| Path     | Contents                                                                                                 |
| -------- | -------------------------------------------------------------------------------------------------------- |
| `addon/` | Static plugin files: manifest, bootstrap entry point, default preferences, locale strings, settings pane |
| `src/`   | TypeScript source. `hooks.ts` holds the lifecycle, `ui/` the interface code                              |
| `test/`  | Tests that run inside Zotero. `test/engine/` covers the citation logic end to end with a dummy document  |
| `docs/`  | Plans and design notes                                                                                   |

## Licence

[AGPL-3.0-or-later](LICENSE), the same licence as Zotero and the plugin template.

The icon is the template's placeholder and will be replaced.
