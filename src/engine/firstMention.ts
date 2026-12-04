/**
 * Works out which cited items introduce an acronym.
 *
 * Pure logic with no Zotero globals, so tests can import it directly.
 *
 * Rule (proven in Phase 0): an organization is introduced by the first
 * citation, in document order, that mentions it. Every item by that
 * organization inside that citation is an introducer, so several works
 * cited together still collapse into one author group, as in
 * "(World Health Organization [WHO], 2020, 2021)".
 *
 * Note styles print each work separately, so there only the first work by
 * the organization in that citation is an introducer (scope "first-item").
 */

/** Which items of the introducing citation introduce an organization. */
export type IntroducerScope = "citation" | "first-item";

/**
 * @param citations - The item IDs of each citation, in document order, and
 *   items in citation order
 * @param organizationsOf - The organizations of an item that count, which
 *   means those with an acronym in the document map
 * @param scope - "citation" (default) flags every item by the organization
 *   in the introducing citation, "first-item" only the first one
 * @returns the IDs of the items that introduce at least one organization
 */
export function findIntroducers<ID>(
  citations: readonly (readonly ID[])[],
  organizationsOf: (itemID: ID) => readonly string[],
  scope: IntroducerScope = "citation",
): Set<ID> {
  const introduced = new Set<string>();
  const introducers = new Set<ID>();
  for (const itemIDs of citations) {
    // Organizations are marked as introduced only after the whole citation
    // has been seen, so that every item by them in this citation counts.
    const introducedHere = new Set<string>();
    for (const itemID of itemIDs) {
      for (const organization of organizationsOf(itemID)) {
        if (introduced.has(organization)) {
          continue;
        }
        if (scope === "first-item" && introducedHere.has(organization)) {
          continue;
        }
        introducedHere.add(organization);
        introducers.add(itemID);
      }
    }
    for (const organization of introducedHere) {
      introduced.add(organization);
    }
  }
  return introducers;
}
