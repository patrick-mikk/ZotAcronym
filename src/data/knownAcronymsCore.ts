/**
 * Pure logic for the built-in table of known acronyms: the name
 * normalizer, the test for what counts as an acronym, the choice between
 * several short names, the merge with the hand-curated overrides, and the
 * name index.
 *
 * This module uses no Zotero globals and imports nothing, because the
 * generator script (scripts/known-acronyms/build.mjs) imports it directly
 * in Node, so the file and the plugin always agree on how names match.
 */

/** One organization in the table: its acronym and the names it goes by. */
export interface KnownEntry {
  /** Wikidata item ID, absent for entries added only by the overrides. */
  id?: string;
  acronym: string;
  /** The English label first, then aliases. */
  names: string[];
}

/** Shape of scripts/known-acronyms/overrides.json. */
export interface KnownOverrides {
  /** Added entries, or replacements of the Wikidata entry with the same id. */
  entries?: KnownEntry[];
  /** Wikidata item IDs to leave out. */
  remove?: string[];
  /** Names never mapped to any acronym. */
  removeNames?: string[];
}

/** The header object at the top of known-acronyms.json. */
export interface KnownHeader {
  source: string;
  license: string;
  /** The SPARQL endpoint the data was queried from. */
  endpoint: string;
  queried: string;
  entries: number;
  names: number;
  ambiguousNamesDropped: number;
  minSitelinks: number;
  generator: string;
}

/** The file format: a header and entries as [id, acronym, ...names]. */
export interface KnownFile {
  header: KnownHeader;
  entries: [string, string, ...string[]][];
}

/**
 * Normalize an organization name for matching. Case-insensitive, accents
 * removed, "&" read as "and", punctuation and apostrophes removed, spaces
 * collapsed and a leading "The" dropped. Spelling variants such as
 * "Organisation" and "Organization" are not merged here; they match only
 * when one of them is listed as an alias.
 */
export function normalizeName(name: string): string {
  let text = name
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    // Apostrophes join: "Children's" becomes "childrens".
    .replace(/['‘’ʼ`´]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  if (text.startsWith("the ")) {
    text = text.slice(4);
  }
  return text;
}

/**
 * Whether a short name looks like an acronym or initialism rather than a
 * shortened word: 2 to 10 characters without spaces, starting with a
 * capital or a digit, with at least two capitals and digits together
 * (one of them a capital), no more lowercase letters than capitals, and
 * otherwise only digits, "&" and "-". So "WHO", "UNICEF", "AT&T", "G20"
 * and "DfID" pass, while "Reuters", "Unicef" and
 * "Ofcom" do not.
 */
export function isAcronymLike(short: string): boolean {
  if (!/^[\p{Lu}0-9][\p{L}0-9&-]{1,9}$/u.test(short)) {
    return false;
  }
  if (/[&-]{2}|[&-]$/.test(short)) {
    return false;
  }
  const upper = (short.match(/\p{Lu}/gu) ?? []).length;
  const lower = (short.match(/\p{Ll}/gu) ?? []).length;
  const digits = (short.match(/[0-9]/g) ?? []).length;
  return upper >= 1 && upper + digits >= 2 && lower <= upper;
}

function shapeRank(short: string): number {
  if (/^[A-Z]+$/.test(short)) {
    return 0;
  }
  if (/^[A-Z0-9&-]+$/.test(short)) {
    return 1;
  }
  return 2;
}

/**
 * Pick the best of an organization's short names, or undefined when none
 * qualifies. Short names that are not acronym-like are skipped, and so is
 * one equal to the label, unless the label is itself an acronym (Wikidata
 * labels UNICEF and UNESCO that way; their full names are aliases). Among
 * the rest: plain capital letters first, then capitals with digits, "&" or
 * "-", then mixed case; then the shorter; then alphabetical order, so the
 * choice never depends on query order.
 */
export function pickShortName(
  shorts: string[],
  label: string,
): string | undefined {
  const labelIsAcronym = isAcronymLike(label.trim());
  const normalizedLabel = normalizeName(label);
  const candidates = [...new Set(shorts.map((s) => s.trim()))].filter(
    (s) =>
      isAcronymLike(s) &&
      (labelIsAcronym || normalizeName(s) !== normalizedLabel),
  );
  candidates.sort(
    (a, b) =>
      shapeRank(a) - shapeRank(b) ||
      a.length - b.length ||
      (a < b ? -1 : a > b ? 1 : 0),
  );
  return candidates[0];
}

/**
 * The full names to index for an organization: the label, then the aliases
 * in alphabetical order, leaving out short forms (anything acronym-like or
 * in capitals only), web addresses, names that repeat the acronym at the
 * end, as in "World Health Organization (WHO)", and duplicates after
 * normalization.
 */
export function pickNames(
  label: string,
  aliases: string[],
  acronym: string,
): string[] {
  const acronymKey = normalizeName(acronym);
  const seen = new Set<string>();
  const names: string[] = [];
  const sorted = [...aliases].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  for (const raw of [label, ...sorted]) {
    const name = raw.trim().replace(/\s+/g, " ");
    const key = normalizeName(name);
    if (
      !key ||
      seen.has(key) ||
      key === acronymKey ||
      key.endsWith(` ${acronymKey}`) ||
      isAcronymLike(name) ||
      /^[\p{Lu}0-9&.\s-]+$/u.test(name) ||
      /^\S+\.[a-z]{2,}(\/\S*)?$|:\/\/|^www\./i.test(name)
    ) {
      continue;
    }
    seen.add(key);
    names.push(name);
  }
  return names;
}

/**
 * Apply the overrides to the Wikidata entries. Overrides win. An override
 * entry with the id of a Wikidata entry takes its place: the override's
 * acronym, its names first, then the Wikidata names it does not repeat. An
 * override entry with another id or none is added. Every name an override
 * entry gives is taken away from all other entries, so it cannot become
 * ambiguous. Removed ids and names are dropped.
 */
export function applyOverrides(
  entries: KnownEntry[],
  overrides: KnownOverrides,
): KnownEntry[] {
  const removedIds = new Set(overrides.remove ?? []);
  const removedNames = new Set(
    (overrides.removeNames ?? []).map(normalizeName),
  );
  const overrideEntries = overrides.entries ?? [];
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const claimed = new Set(
    overrideEntries.flatMap((entry) => entry.names).map(normalizeName),
  );
  const keep = (name: string) => {
    const key = normalizeName(name);
    return !claimed.has(key) && !removedNames.has(key);
  };
  const replaced = new Set<string>();
  const result: KnownEntry[] = [];
  for (const override of overrideEntries) {
    const names = override.names.filter(
      (name) => !removedNames.has(normalizeName(name)),
    );
    const base = override.id ? byId.get(override.id) : undefined;
    if (base?.id) {
      replaced.add(base.id);
      names.push(...base.names.filter(keep));
    }
    if (names.length) {
      result.push({ ...override, names });
    }
  }
  for (const entry of entries) {
    if (entry.id && (removedIds.has(entry.id) || replaced.has(entry.id))) {
      continue;
    }
    const names = entry.names.filter(keep);
    if (names.length) {
      result.push({ ...entry, names });
    }
  }
  return result;
}

/** The name index and the names left out of it as ambiguous. */
export interface KnownIndex {
  map: Map<string, string>;
  ambiguous: Set<string>;
}

/**
 * Index every name of every entry under its normalized form. A normalized
 * name that two entries give different acronyms is ambiguous and left out.
 * Names that normalize to nothing, or to the acronym itself, are skipped.
 */
export function buildIndex(entries: Iterable<KnownEntry>): KnownIndex {
  const map = new Map<string, string>();
  const ambiguous = new Set<string>();
  for (const entry of entries) {
    const acronymKey = normalizeName(entry.acronym);
    for (const name of entry.names) {
      const key = normalizeName(name);
      if (!key || key === acronymKey || ambiguous.has(key)) {
        continue;
      }
      const existing = map.get(key);
      if (existing === undefined) {
        map.set(key, entry.acronym);
      } else if (existing !== entry.acronym) {
        map.delete(key);
        ambiguous.add(key);
      }
    }
  }
  return { map, ambiguous };
}

/** Read the entries of a parsed known-acronyms.json, checking its shape. */
export function entriesFromFile(value: unknown): KnownEntry[] {
  const file = value as KnownFile;
  if (
    !file ||
    typeof file !== "object" ||
    typeof file.header !== "object" ||
    !Array.isArray(file.entries)
  ) {
    throw new Error("known-acronyms.json is malformed");
  }
  return file.entries.map((row) => {
    if (
      !Array.isArray(row) ||
      row.length < 3 ||
      !row.every((cell) => typeof cell === "string")
    ) {
      throw new Error("known-acronyms.json has a malformed entry");
    }
    const [id, acronym, ...names] = row;
    return id ? { id, acronym, names } : { acronym, names };
  });
}
