/**
 * Prototype acronym logic for the Phase 0 feasibility test: reading acronyms
 * from the Extra field and working out which cited items introduce one.
 */

const EXTRA_LINE = /^\s*Author Acronym:\s*(.+?)\s*=\s*(.+?)\s*$/i;

/**
 * Read acronym lines from an Extra field, or from the `note` property that
 * Zotero's CSL JSON conversion copies it to.
 *
 * Line format: `Author Acronym: World Health Organization = WHO`
 */
export function parseAcronyms(extra: string | undefined): Map<string, string> {
  const acronyms = new Map<string, string>();
  for (const line of (extra || "").split("\n")) {
    const match = EXTRA_LINE.exec(line);
    if (match) {
      acronyms.set(match[1], match[2]);
    }
  }
  return acronyms;
}

/** The organization (single-field) authors of a CSL JSON item. */
export function organizationAuthors(cslItem: any): string[] {
  return (cslItem?.author || [])
    .map((name: any) => name.literal)
    .filter((literal: unknown) => typeof literal === "string");
}

/**
 * Work out which items introduce an acronym.
 *
 * An acronym is introduced by the first citation, in document order, that
 * cites its organization. Every item by that organization in that citation
 * counts as an introducer, so that several works cited together still
 * collapse into one author group.
 *
 * @param citations - Item IDs of each citation, in document order
 * @param organizationsOf - The organizations with an acronym for an item
 */
export function findIntroducers<ID>(
  citations: ID[][],
  organizationsOf: (itemID: ID) => string[],
): Set<ID> {
  const introduced = new Set<string>();
  const introducers = new Set<ID>();
  for (const itemIDs of citations) {
    const introducedHere = new Set<string>();
    for (const itemID of itemIDs) {
      for (const organization of organizationsOf(itemID)) {
        if (!introduced.has(organization)) {
          introducedHere.add(organization);
          introducers.add(itemID);
        }
      }
    }
    for (const organization of introducedHere) {
      introduced.add(organization);
    }
  }
  return introducers;
}
