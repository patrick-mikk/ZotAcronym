/**
 * The acronym the item pane suggests for an organization that has none on
 * the shown item. Sources, in order:
 *
 * 1. "library": the acronym the organization already has elsewhere in the
 *    same library (the most used one, from the library index)
 * 2. "known": a built-in acronym for well-known organizations, when a
 *    lookup is given
 * 3. "generated": initials from the name, see `generateAcronym`
 *
 * Nothing is written: the user confirms a suggestion in the item pane.
 */

import { generateAcronym } from "./generateAcronym";

export type SuggestionSource = "library" | "known" | "generated";

export interface AcronymSuggestion {
  acronym: string;
  source: SuggestionSource;
}

/** A lookup of built-in acronyms. May answer at once or later. */
export type KnownAcronymLookup = (
  organization: string,
) => string | undefined | Promise<string | undefined>;

export interface SuggestionSources {
  /** The acronym used for an organization in a library, if any. */
  getLibraryAcronym(
    libraryID: number,
    organization: string,
  ): string | undefined;
  /** Built-in acronyms. Without it, that source is skipped. */
  lookupKnownAcronym?: KnownAcronymLookup;
}

/** A suggestion must fit on an acronym line. */
function usable(acronym: string | undefined): string | undefined {
  const value = acronym?.trim();
  return value && !/[=\r\n]/.test(value) ? value : undefined;
}

export async function suggestAcronym(
  libraryID: number,
  organization: string,
  sources: SuggestionSources,
): Promise<AcronymSuggestion | undefined> {
  const name = organization.trim();
  if (!name) {
    return undefined;
  }
  const fromLibrary = usable(sources.getLibraryAcronym(libraryID, name));
  if (fromLibrary) {
    return { acronym: fromLibrary, source: "library" };
  }
  if (sources.lookupKnownAcronym) {
    try {
      const known = usable(await sources.lookupKnownAcronym(name));
      if (known) {
        return { acronym: known, source: "known" };
      }
    } catch (e) {
      // A broken lookup must not stop the other sources.
      if (typeof Zotero !== "undefined") {
        Zotero.logError(e instanceof Error ? e : new Error(String(e)));
      }
    }
  }
  const generated = generateAcronym(name);
  return generated ? { acronym: generated, source: "generated" } : undefined;
}
