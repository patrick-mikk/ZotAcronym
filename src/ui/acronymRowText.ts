/**
 * The text shown and edited in the item pane's "Author acronym" row.
 *
 * Pure functions with no Zotero globals, so tests can import them directly.
 *
 * Text form:
 * - An item with one organization author shows just the acronym: `WHO`.
 *   Typing an acronym sets it, clearing the field removes it.
 * - An item with several organization authors shows one
 *   `Organization = ACRONYM` pair per organization that has an acronym,
 *   separated by semicolons, in creator order:
 *   `World Health Organization = WHO; World Bank = WB`.
 *   Adding a pair sets that acronym, removing a pair (or clearing the
 *   field) removes it. Organizations missing from the text lose their
 *   acronym.
 * - The pair form is also accepted for an item with one organization.
 * - A pair splits on its last `=`, like the Extra line itself, so names may
 *   contain `=` and `;`, but acronyms may contain neither in the pair form.
 */

/** Separator between pairs, as written. */
const PAIR_SEPARATOR = "; ";

/** Why a row value could not be read. */
export class AcronymRowError extends Error {
  constructor(
    message: string,
    /** Fluent ID (without plugin prefix) for the message shown to users. */
    readonly l10nID: AcronymRowErrorID,
    readonly l10nArgs: Record<string, string> = {},
  ) {
    super(message);
    this.name = "AcronymRowError";
  }
}

export type AcronymRowErrorID =
  | "item-pane-acronym-error-need-name"
  | "item-pane-acronym-error-unknown-organization"
  | "item-pane-acronym-error-missing-acronym"
  | "item-pane-acronym-error-duplicate";

/**
 * Format the row text.
 *
 * @param organizations - The item's organization creators, in order
 * @param acronyms - The item's acronyms, organization to acronym
 */
export function formatAcronymRow(
  organizations: readonly string[],
  acronyms: ReadonlyMap<string, string>,
): string {
  if (organizations.length === 1) {
    return acronyms.get(organizations[0]) ?? "";
  }
  return organizations
    .filter((name) => acronyms.has(name))
    .map((name) => `${name} = ${acronyms.get(name)}`)
    .join(PAIR_SEPARATOR);
}

/**
 * Read the row text back.
 *
 * @param text - What the user typed
 * @param organizations - The item's organization creators, in order
 * @returns every organization in `organizations`, mapped to its new acronym
 *   or to null when it should have none
 * @throws AcronymRowError if the text cannot be read unambiguously
 */
export function parseAcronymRow(
  text: string,
  organizations: readonly string[],
): Map<string, string | null> {
  const result = new Map<string, string | null>(
    organizations.map((name) => [name, null]),
  );
  const value = text.trim();
  if (!value) {
    return result;
  }

  // A bare acronym, without "=", is only clear for a single organization.
  if (!value.includes("=")) {
    if (organizations.length !== 1) {
      throw new AcronymRowError(
        "Use 'Organization = ACRONYM' when the item has several organizations",
        "item-pane-acronym-error-need-name",
      );
    }
    result.set(organizations[0], value);
    return result;
  }

  const seen = new Set<string>();
  // Segments are joined back together until they name a known organization,
  // so names that contain ";" still work.
  let pending = "";
  for (const segment of value.split(";")) {
    pending = pending ? `${pending};${segment}` : segment;
    if (!pending.trim()) {
      pending = "";
      continue;
    }
    const split = pending.lastIndexOf("=");
    if (split < 0) {
      continue;
    }
    const name = findOrganization(pending.slice(0, split), organizations);
    if (name === undefined) {
      continue;
    }
    const acronym = pending.slice(split + 1).trim();
    if (!acronym) {
      throw new AcronymRowError(
        `No acronym given for ${name}`,
        "item-pane-acronym-error-missing-acronym",
        { organization: name },
      );
    }
    if (seen.has(name)) {
      throw new AcronymRowError(
        `${name} is given more than once`,
        "item-pane-acronym-error-duplicate",
        { organization: name },
      );
    }
    seen.add(name);
    result.set(name, acronym);
    pending = "";
  }

  if (pending.trim()) {
    // Name the first part that could not be matched.
    const first = pending.split(";").find((part) => part.trim()) ?? pending;
    const split = first.lastIndexOf("=");
    const name = (split < 0 ? first : first.slice(0, split)).trim();
    throw new AcronymRowError(
      `${name} is not an organization author of this item`,
      "item-pane-acronym-error-unknown-organization",
      { organization: name },
    );
  }
  return result;
}

/**
 * Match a typed name to one of the item's organizations: exactly after
 * trimming first, then ignoring case and repeated spaces.
 */
function findOrganization(
  typed: string,
  organizations: readonly string[],
): string | undefined {
  const name = typed.trim();
  if (organizations.includes(name)) {
    return name;
  }
  const loose = normalize(name);
  const matches = organizations.filter((org) => normalize(org) === loose);
  return matches.length === 1 ? matches[0] : undefined;
}

function normalize(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}
