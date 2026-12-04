/**
 * Item-level access to acronyms, stored as lines in the Extra field.
 */

import { parseAcronyms, setAcronym } from "./extraField";

/** Creator field mode for single-field (organization) names. */
const SINGLE_FIELD = 1;

/**
 * Names of the item's organization creators: single-field creators of any
 * creator type, without duplicates, in creator order.
 */
export function getOrganizationCreators(item: Zotero.Item): string[] {
  if (!item.isRegularItem()) {
    return [];
  }
  const names = new Set<string>();
  for (const creator of item.getCreators()) {
    const name = creator.lastName?.trim();
    if (Number(creator.fieldMode) === SINGLE_FIELD && name) {
      names.add(name);
    }
  }
  return [...names];
}

/** All acronyms in the item's Extra field, organization to acronym. */
export function getItemAcronyms(item: Zotero.Item): Map<string, string> {
  if (!item.isRegularItem()) {
    return new Map();
  }
  return parseAcronyms(item.getField("extra") as string);
}

/** The item's acronym for one organization, if it has one. */
export function getItemAcronym(
  item: Zotero.Item,
  organization: string,
): string | undefined {
  return getItemAcronyms(item).get(organization.trim());
}

/**
 * Change the acronym line on an unsaved item, for callers that save several
 * items in one transaction.
 *
 * @returns whether the item changed and needs saving
 */
export function applyItemAcronym(
  item: Zotero.Item,
  organization: string,
  acronym: string | null,
): boolean {
  if (!item.isRegularItem()) {
    throw new Error(
      `Item ${item.libraryKey} is not a regular item and has no Extra field`,
    );
  }
  if (!item.isEditable()) {
    throw new Error(`Item ${item.libraryKey} is not editable`);
  }
  const extra = (item.getField("extra") as string) || "";
  const next = setAcronym(extra, organization, acronym);
  if (next === extra) {
    return false;
  }
  // setField trims and normalises the value, then returns whether it really
  // changed (the typings declare void).
  return Boolean(item.setField("extra", next) as unknown);
}

/**
 * Set or remove (with null or "") the acronym for one organization and save
 * the item. Nothing is saved when the Extra field would not change.
 *
 * @returns whether the item was saved
 * @throws for notes, attachments and other non-regular items, items in
 *   read-only libraries, and invalid names or acronyms
 */
export async function setItemAcronym(
  item: Zotero.Item,
  organization: string,
  acronym: string | null,
): Promise<boolean> {
  if (!applyItemAcronym(item, organization, acronym)) {
    return false;
  }
  await item.saveTx();
  return true;
}
