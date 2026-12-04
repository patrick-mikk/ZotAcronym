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
import {
  knownAcronymsInfo,
  loadKnownAcronyms,
  lookupKnownAcronym,
} from "./knownAcronyms";

export interface DataApi {
  index: AcronymIndex;
  getOrganizationCreators: typeof getOrganizationCreators;
  getItemAcronyms: typeof getItemAcronyms;
  getItemAcronym: typeof getItemAcronym;
  setItemAcronym: typeof setItemAcronym;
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
  return {
    index,
    getOrganizationCreators,
    getItemAcronyms,
    getItemAcronym,
    setItemAcronym,
    loadKnownAcronyms,
    lookupKnownAcronym,
    knownAcronymsInfo,
  };
}

export function stopDataLayer(data: DataApi | undefined): void {
  data?.index.destroy();
}
