# Updating the known acronyms table

The item pane's smart suggestions use a table of organizations and the acronyms they use. It lives in `addon/content/data/known-acronyms.json` and is committed, like the style variants. The plugin build never fetches it.

## Regenerate

```bash
npm run known-acronyms:update
```

This needs network access and Node.js 22.18 or later, because the script loads the shared TypeScript module `src/data/knownAcronymsCore.ts` directly. Behind an HTTPS proxy, set `NODE_USE_ENV_PROXY=1` so that Node's `fetch` uses it.

The script queries the new Wikidata Query Service at `https://query-next.wikidata.org/sparql`. To use another endpoint, for example the older `https://query.wikidata.org/sparql` while the new one is down, set `WIKIDATA_SPARQL_URL`. There is no automatic fallback, so one run never mixes data from two services. The header of the generated file records the endpoint used. A run makes about 100 requests, one at a time, and takes a few minutes.

Options, passed after `--`:

| Option              | What it does                                                                           |
| ------------------- | -------------------------------------------------------------------------------------- |
| `--min-sitelinks N` | Minimum number of sitelinks (Wikipedia and sister project pages). Default 1.           |
| `--cache DIR`       | Keeps the raw query results in `DIR` and reuses them, handy while tuning filters.      |
| `--report FILE`     | Writes the organizations that were left out, with the reason, and the ambiguous names. |

Review the diff of the JSON file before committing it, and update the count in the README and changelog if it moved a lot.

## How the table is made

`scripts/known-acronyms/build.mjs` queries Wikidata once per class of organization: intergovernmental and international bodies, UN and EU bodies, government agencies, ministries and departments, central banks, statistical offices, health agencies, NGOs, charities and foundations, professional, learned and medical societies, standards bodies, research institutes and think tanks. The list of classes is at the top of the script. Subclasses count too.

An organization is kept when it has a short name (property P1813) in English or in the language-neutral "mul" form, and at least one sitelink, which is usually a Wikipedia article. Then:

- Universities, schools, sports bodies, political parties, museums, hospitals, libraries, the military and the media are left out, even when they also belong to one of the classes.
- The short name must look like an acronym: 2 to 10 characters without spaces or dots, at least two capitals or digits, and no more lowercase letters than capitals. "WHO", "AT&T" and "DfID" pass. "Reuters" and "Ofcom" do not.
- With several such short names, the script prefers plain capitals, then the shortest, then alphabetical order.
- The names are the English label and English aliases, without short forms and web addresses. When the label is itself the acronym, as Wikidata has it for UNICEF and UNESCO, only the aliases are used.
- Dissolved organizations are kept, because older reports by them are still cited.
- A name that two organizations give different acronyms is dropped as ambiguous. Generic names such as "Ministry of Defence" fall out this way.

The same normalizer is used by the script and by the plugin. It ignores case, accents, punctuation and apostrophes, reads "&" as "and", and drops a leading "The". It does not merge British and American spellings, which match only through Wikidata aliases.

## Corrections by hand

`scripts/known-acronyms/overrides.json` wins over Wikidata.

- An entry with the `id` of a Wikidata item replaces that item's acronym. Its names come first, followed by the Wikidata names.
- An entry without an `id`, or with one Wikidata did not return, is added.
- Every name an entry lists is taken away from all other entries.
- `remove` drops Wikidata items by ID. Say why in `_removeNotes`.
- `removeNames` drops single names.

When someone reports a wrong or missing acronym, fix it on Wikidata if it is wrong there, and add an override so the plugin does not wait for the next rebuild.

## Licence

Wikidata's data is available under CC0 1.0, so the table can ship with the plugin without conditions. The README still credits Wikidata.
