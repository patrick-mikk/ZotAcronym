/**
 * The document-level acronym map and the per-item facts derived from it.
 *
 * Pure logic with no Zotero globals, so tests can import it directly. It
 * works on CSL JSON items, the form in which Zotero embeds item data in the
 * document, so a document renders the same on any computer.
 */

import { parseAcronyms } from "../data/extraField";

/** A CSL JSON name. Organizations have a `literal`, people do not. */
interface CslName {
  literal?: unknown;
}

/** The parts of a CSL JSON item this module reads. */
export interface CslItemLike {
  note?: unknown;
  [variable: string]: unknown;
}

/**
 * CSL name variables other than `author`, including the citeproc-js
 * `editor-translator`. Used when an item has no author, which is the case
 * the styles fill with `<substitute>`.
 */
const OTHER_NAME_VARIABLES = [
  "chair",
  "collection-editor",
  "compiler",
  "composer",
  "container-author",
  "contributor",
  "curator",
  "director",
  "editor",
  "editor-translator",
  "editorial-director",
  "executive-producer",
  "guest",
  "host",
  "illustrator",
  "interviewer",
  "narrator",
  "organizer",
  "original-author",
  "performer",
  "producer",
  "recipient",
  "reviewed-author",
  "script-writer",
  "series-creator",
  "translator",
];

function literals(names: unknown): string[] {
  if (!Array.isArray(names)) {
    return [];
  }
  const result: string[] = [];
  for (const name of names as CslName[]) {
    if (typeof name?.literal === "string" && name.literal.trim()) {
      result.push(name.literal.trim());
    }
  }
  return result;
}

/**
 * The organizations of a CSL JSON item: the `literal` names of its authors
 * if it has any author names, otherwise the `literal` names of its other
 * name variables. No duplicates, in item order.
 */
export function itemOrganizations(item: CslItemLike | undefined): string[] {
  if (!item) {
    return [];
  }
  const authors = item.author;
  if (Array.isArray(authors) && authors.length) {
    return [...new Set(literals(authors))];
  }
  const names = new Set<string>();
  for (const variable of OTHER_NAME_VARIABLES) {
    for (const literal of literals(item[variable])) {
      names.add(literal);
    }
  }
  return [...names];
}

/** The acronym lines in an item's CSL JSON `note`, organization to acronym. */
export function itemAcronyms(
  item: CslItemLike | undefined,
): Map<string, string> {
  return parseAcronyms(typeof item?.note === "string" ? item.note : undefined);
}

/**
 * Everything the plugin reads from one item. Kept per item so that the
 * adapter can reuse it while the item is unchanged.
 */
export interface ItemFacts {
  organizations: string[];
  acronyms: ReadonlyMap<string, string>;
}

export function itemFacts(item: CslItemLike | undefined): ItemFacts {
  return {
    organizations: itemOrganizations(item),
    acronyms: itemAcronyms(item),
  };
}

/**
 * Merge per-item acronym maps, given in document order, into the document
 * map. The first line seen for an organization wins.
 */
export function mergeAcronyms(
  maps: Iterable<ReadonlyMap<string, string>>,
): Map<string, string> {
  const acronyms = new Map<string, string>();
  for (const map of maps) {
    for (const [organization, acronym] of map) {
      if (!acronyms.has(organization)) {
        acronyms.set(organization, acronym);
      }
    }
  }
  return acronyms;
}

/**
 * Build the document map, organization to acronym, from the acronym lines
 * in each item's CSL JSON `note`. Items must come in document order. The
 * first line seen for an organization wins.
 */
export function collectDocumentAcronyms(
  items: Iterable<CslItemLike | undefined>,
): Map<string, string> {
  return mergeAcronyms(Array.from(items, itemAcronyms));
}

/**
 * A string that changes whenever the rendering of an item may change:
 * whether it introduces an acronym, and the acronyms of its organizations.
 * Empty for an item that the plugin does not affect.
 */
export function itemSignature(
  organizations: readonly string[],
  acronyms: ReadonlyMap<string, string>,
  isIntroducer: boolean,
): string {
  const parts = organizations
    .filter((organization) => acronyms.has(organization))
    .map((organization) => `${organization}=${acronyms.get(organization)}`);
  if (!parts.length) {
    return "";
  }
  return `${isIntroducer ? "intro" : "later"}\n${parts.join("\n")}`;
}

/** Organizations that were added, removed or given another acronym. */
export function changedOrganizations(
  before: ReadonlyMap<string, string>,
  after: ReadonlyMap<string, string>,
): Set<string> {
  const changed = new Set<string>();
  for (const [organization, acronym] of before) {
    if (after.get(organization) !== acronym) {
      changed.add(organization);
    }
  }
  for (const organization of after.keys()) {
    if (!before.has(organization)) {
      changed.add(organization);
    }
  }
  return changed;
}
