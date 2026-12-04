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
   * Built-in acronyms used by `suggestAcronym`. None by default. Set it to
   * plug in a lookup.
   */
  lookupKnownAcronym?: KnownAcronymLookup;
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
        lookupKnownAcronym: data.lookupKnownAcronym,
      }),
    lookupKnownAcronym: undefined,
  };
  return data;
}

export function stopDataLayer(data: DataApi | undefined): void {
  data?.index.destroy();
}
