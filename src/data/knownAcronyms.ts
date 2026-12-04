/**
 * The built-in table of known acronyms, used for smart suggestions in the
 * item pane: "United Nations Children's Fund" gives UNICEF rather than
 * plain initials.
 *
 * The table, `known-acronyms.json`, is generated from Wikidata plus
 * hand-curated overrides by scripts/known-acronyms/build.mjs and ships with
 * the plugin. It is read once from the plugin's chrome URL, the way the
 * style variants manifest is, and only when first needed.
 *
 * Lookup is synchronous so it can be called while rendering. It answers
 * undefined until the table has loaded, so callers that want an answer
 * await `loadKnownAcronyms()` first:
 *
 *   await loadKnownAcronyms();
 *   const acronym = lookupKnownAcronym(name);
 */

import { config } from "../../package.json";
import {
  buildIndex,
  entriesFromFile,
  normalizeName,
} from "./knownAcronymsCore";
import type { KnownHeader } from "./knownAcronymsCore";

export const KNOWN_ACRONYMS_URL = `chrome://${config.addonRef}/content/data/known-acronyms.json`;

let index: Map<string, string> | undefined;
let header: KnownHeader | undefined;
let loading: Promise<void> | undefined;

/**
 * Load the table, once. Later calls return the same promise. Rejects if
 * the file is missing or malformed, and then allows a retry.
 */
export function loadKnownAcronyms(): Promise<void> {
  if (!loading) {
    loading = Zotero.File.getContentsFromURLAsync(KNOWN_ACRONYMS_URL).then(
      (text) => {
        const parsed = JSON.parse(text);
        index = buildIndex(entriesFromFile(parsed)).map;
        header = parsed.header as KnownHeader;
      },
    );
    loading.catch(() => {
      loading = undefined;
    });
  }
  return loading;
}

/** Whether the table has loaded. */
export function knownAcronymsLoaded(): boolean {
  return !!index;
}

/**
 * The usual acronym of an organization, or undefined if the name is not in
 * the table or the table has not loaded yet. Names match after
 * normalization: case, accents, "&" against "and", punctuation and a
 * leading "The" do not matter.
 */
export function lookupKnownAcronym(organization: string): string | undefined {
  if (!index || typeof organization !== "string") {
    return undefined;
  }
  const key = normalizeName(organization);
  return key ? index.get(key) : undefined;
}

/** The table's header (source, query date, counts), once loaded. */
export function knownAcronymsInfo(): KnownHeader | undefined {
  return header;
}
