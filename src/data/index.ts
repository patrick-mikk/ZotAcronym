/**
 * Data layer entry point: the running index and the item-level functions,
 * exposed as `addon.api.data` for the UI and for tests.
 */

import { AcronymIndex } from "./acronymIndex";
import {
  getItemAcronym,
  getItemAcronyms,
  getOrganizationCreators,
  setItemAcronym,
} from "./acronymStore";
import { generateAcronym } from "./generateAcronym";
import {
  knownAcronymsInfo,
  loadKnownAcronyms,
  lookupKnownAcronym,
} from "./knownAcronyms";
import {
  suggestAcronym,
  type AcronymSuggestion,
  type KnownAcronymLookup,
} from "./suggestAcronym";

export interface DataApi {
  index: AcronymIndex;
  getOrganizationCreators: typeof getOrganizationCreators;
  getItemAcronyms: typeof getItemAcronyms;
  getItemAcronym: typeof getItemAcronym;
  setItemAcronym: typeof setItemAcronym;
  generateAcronym: typeof generateAcronym;
  /**
   * The acronym to suggest for an organization without one on an item:
   * the library's, then a built-in one, then generated initials.
   */
  suggestAcronym(
    libraryID: number,
    organization: string,
  ): Promise<AcronymSuggestion | undefined>;
  /**
   * The built-in lookup `suggestAcronym` uses. It loads the table of known
   * acronyms on first use. Tests may replace it.
   */
  knownAcronymLookup?: KnownAcronymLookup;
  /** Load the built-in table of known acronyms, once. */
  loadKnownAcronyms: typeof loadKnownAcronyms;
  /** Known acronym for a name; undefined until the table has loaded. */
  lookupKnownAcronym: typeof lookupKnownAcronym;
  knownAcronymsInfo: typeof knownAcronymsInfo;
}

/** Create the index and start building it without waiting for the build. */
export function startDataLayer(): DataApi {
  const index = new AcronymIndex();
  index.start();
  const data: DataApi = {
    index,
    getOrganizationCreators,
    getItemAcronyms,
    getItemAcronym,
    setItemAcronym,
    generateAcronym,
    suggestAcronym: (libraryID, organization) =>
      suggestAcronym(libraryID, organization, {
        getLibraryAcronym: (id, name) => index.getAcronym(id, name),
        lookupKnownAcronym: data.knownAcronymLookup,
      }),
    knownAcronymLookup: async (organization) => {
      await loadKnownAcronyms();
      return lookupKnownAcronym(organization);
    },
    loadKnownAcronyms,
    lookupKnownAcronym,
    knownAcronymsInfo,
  };
  return data;
}

export function stopDataLayer(data: DataApi | undefined): void {
  data?.index.destroy();
}
