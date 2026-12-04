/**
 * Reading and writing acronym lines in an item's Extra field.
 *
 * Line format: `Author Acronym: World Health Organization = WHO`
 *
 * Pure functions with no Zotero globals: the plugin uses them on the Extra
 * field, and the citation engine uses them on the CSL JSON `note` property,
 * which is where Zotero copies Extra lines it does not recognise.
 *
 * Rules:
 * - The label is matched case-insensitively and tolerates extra whitespace
 *   around it and inside it (`  author   ACRONYM :`). It is always written
 *   as `Author Acronym: `.
 * - Lines may end in `\n`, `\r\n` or `\r`.
 * - The value is split on its last `=`, so organization names may contain
 *   `=` but acronyms may not. Both halves are trimmed.
 * - A line with an empty organization or an empty acronym is ignored.
 * - Organization names compare exactly after trimming: case, punctuation and
 *   inner whitespace all matter, the same as Zotero's own creator names.
 * - If one organization has several lines, the first one (top to bottom)
 *   wins. `setAcronym` collapses such duplicates into a single line.
 */

export const ACRONYM_LABEL = "Author Acronym";

const LINE = /^\s*author\s+acronym\s*:(.*)$/i;
const LINE_BREAK = /\r\n|\n|\r/;

interface AcronymLine {
  organization: string;
  acronym: string;
}

/** Parse one line, or return null if it is not a usable acronym line. */
function parseLine(line: string): AcronymLine | null {
  const match = LINE.exec(line);
  if (!match) {
    return null;
  }
  const value = match[1];
  const split = value.lastIndexOf("=");
  if (split < 0) {
    return null;
  }
  const organization = value.slice(0, split).trim();
  const acronym = value.slice(split + 1).trim();
  if (!organization || !acronym) {
    return null;
  }
  return { organization, acronym };
}

/**
 * Read acronym lines from an Extra field or a CSL JSON `note`.
 *
 * @returns organization name to acronym, in the order the lines appear
 */
export function parseAcronyms(
  extra: string | null | undefined,
): Map<string, string> {
  const acronyms = new Map<string, string>();
  if (!extra) {
    return acronyms;
  }
  for (const line of extra.split(LINE_BREAK)) {
    const parsed = parseLine(line);
    // First line wins, so later duplicates are skipped.
    if (parsed && !acronyms.has(parsed.organization)) {
      acronyms.set(parsed.organization, parsed.acronym);
    }
  }
  return acronyms;
}

/** Format an acronym line in its canonical form. */
export function formatAcronymLine(
  organization: string,
  acronym: string,
): string {
  return `${ACRONYM_LABEL}: ${organization} = ${acronym}`;
}

/**
 * Add, replace or remove the acronym line for one organization.
 *
 * Every other line, and the line breaks between them, are kept exactly.
 * A new line is appended at the end. An existing line is replaced in place,
 * and any duplicate lines for the same organization are removed.
 *
 * @param acronym - The acronym, or null or empty to remove the line
 * @returns the new Extra text, identical to `extra` if nothing changed
 * @throws if the organization is empty, or a value would not read back
 *   as the same line (line breaks, or `=` in the acronym)
 */
export function setAcronym(
  extra: string,
  organization: string,
  acronym: string | null,
): string {
  const name = organization.trim();
  const value = (acronym ?? "").trim();
  if (!name) {
    throw new Error("Organization name is empty");
  }
  if (LINE_BREAK.test(name) || LINE_BREAK.test(value)) {
    throw new Error("Organization name and acronym must be on one line");
  }
  if (value.includes("=")) {
    throw new Error("Acronym must not contain '='");
  }

  // Split with the separators captured, so they can be put back unchanged.
  const parts = (extra || "").split(/(\r\n|\n|\r)/);
  const lines = parts.filter((_, i) => i % 2 === 0);
  const breaks = parts.filter((_, i) => i % 2 === 1);
  const newLine = value ? formatAcronymLine(name, value) : null;

  let replaced = false;
  for (let i = 0; i < lines.length; i++) {
    if (parseLine(lines[i])?.organization !== name) {
      continue;
    }
    if (newLine && !replaced) {
      lines[i] = newLine;
      replaced = true;
      continue;
    }
    // Remove the line together with one adjacent line break.
    lines.splice(i, 1);
    breaks.splice(i < breaks.length ? i : i - 1, 1);
    i--;
  }

  if (newLine && !replaced) {
    const lineBreak = breaks.includes("\r\n") ? "\r\n" : "\n";
    if (lines.length === 1 && lines[0] === "") {
      lines[0] = newLine;
    } else if (lines[lines.length - 1] === "") {
      // Keep a trailing line break at the end.
      lines.splice(lines.length - 1, 0, newLine);
      breaks.push(lineBreak);
    } else {
      lines.push(newLine);
      breaks.push(lineBreak);
    }
  }

  let result = lines[0] ?? "";
  for (let i = 1; i < lines.length; i++) {
    result += breaks[i - 1] + lines[i];
  }
  return result;
}
