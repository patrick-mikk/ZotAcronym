/**
 * What the settings pane shows about the acronyms in a library, and the
 * "apply to items without an acronym" action, kept apart from the DOM so
 * tests can call them with the running plugin's data layer.
 */

import type { DataApi } from "../data";
import type { AcronymUsage } from "../data/acronymIndex";

/** One organization with an acronym, as a row of the settings table. */
export interface OrganizationRow {
  organization: string;
  /** The acronym used on the most items, which "apply" writes. */
  acronym: string;
  /** Every acronym in use, most used first. More than one is a conflict. */
  acronyms: AcronymUsage[];
  /** Items with an acronym line for this organization. */
  itemsWithAcronym: number;
  /** Items by this organization that have no acronym line for it. */
  itemsWithoutAcronym: number;
}

export interface LibraryAcronyms {
  libraryID: number;
  libraryName: string;
  editable: boolean;
  organizations: OrganizationRow[];
  /** The organizations with more than one acronym. */
  conflicts: OrganizationRow[];
}

/**
 * Everything the settings pane lists for one library. Waits for the index
 * to be current first.
 */
export async function getLibraryAcronyms(
  data: DataApi,
  libraryID: number,
): Promise<LibraryAcronyms> {
  const library = Zotero.Libraries.get(libraryID);
  if (!library) {
    throw new Error(`Library ${libraryID} does not exist`);
  }
  await data.index.flush();
  const organizations = await Promise.all(
    data.index.listOrganizations(libraryID).map(async (entry) => {
      const missing = await data.index.findItemsMissingAcronym(
        libraryID,
        entry.organization,
      );
      const itemIDs = new Set(entry.acronyms.flatMap((a) => a.itemIDs));
      return {
        organization: entry.organization,
        acronym: entry.acronyms[0].acronym,
        acronyms: entry.acronyms,
        itemsWithAcronym: itemIDs.size,
        itemsWithoutAcronym: missing.length,
      };
    }),
  );
  return {
    libraryID,
    libraryName: library.name,
    editable: library.editable,
    organizations,
    conflicts: organizations.filter((row) => row.acronyms.length > 1),
  };
}

/**
 * Add an organization's acronym (the one on the most items) to every item
 * by that organization that has none. Items that already have an acronym
 * for it, including a different one, are left alone.
 *
 * @returns the acronym written and the number of items changed
 * @throws if the organization has no acronym in the library, or the
 *   library is read-only
 */
export async function applyOrganizationAcronym(
  data: DataApi,
  libraryID: number,
  organization: string,
): Promise<{ acronym: string; count: number }> {
  await data.index.flush();
  const acronym = data.index.getAcronym(libraryID, organization);
  if (!acronym) {
    throw new Error(`${organization} has no acronym in this library`);
  }
  const count = await data.index.applyToAll(libraryID, organization, acronym);
  await data.index.flush();
  return { acronym, count };
}
