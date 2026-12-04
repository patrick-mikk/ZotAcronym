/**
 * Generate an acronym from an organization's name, for the item pane to
 * suggest. Pure function with no Zotero globals.
 *
 * Rules:
 * - The name is split into words on whitespace. A hyphenated word such as
 *   "Co-operation" counts as one word and gives its first letter, so
 *   "Organisation for Economic Co-operation and Development" gives OECD.
 *   A dash standing on its own between spaces is dropped.
 * - Joining words (of, the, and, for, de, la, und and so on, see
 *   `JOINING_WORDS`) are dropped, in any letter case.
 * - A possessive "'s" is removed, and so are French elisions such as
 *   "l'" and "d'" at the start of a word ("l'Environnement" counts as
 *   "Environnement"). Other punctuation is ignored.
 * - Words made only of digits are left out ("Agenda 2030" gives A).
 * - A word written in capitals with two or more letters, such as NATO or
 *   US (also "U.S."), is kept whole. When every word of the name is in
 *   capitals the name is shouted, not abbreviated, and each word gives
 *   its first letter like any other.
 * - Every other word gives its first letter, in upper case. Letters with
 *   accents keep them.
 *
 * Returns undefined when fewer than two letters result, or when the
 * result is the name itself (a name such as "UNICEF").
 */

/** Joining words, in lower case. */
const JOINING_WORDS = new Set([
  // English
  "a",
  "an",
  "and",
  "at",
  "by",
  "for",
  "in",
  "of",
  "on",
  "the",
  "to",
  "with",
  // French
  "au",
  "aux",
  "d",
  "de",
  "des",
  "du",
  "en",
  "et",
  "l",
  "la",
  "le",
  "les",
  "pour",
  "sur",
  // German
  "der",
  "die",
  "das",
  "des",
  "für",
  "und",
  "zum",
  "zur",
  // Spanish, Italian and Portuguese
  "da",
  "das",
  "dei",
  "del",
  "della",
  "di",
  "do",
  "dos",
  "e",
  "el",
  "los",
  "y",
]);

const LETTER = /\p{L}/u;
const NOT_LETTER_OR_DIGIT = /[^\p{L}\p{N}]/gu;
const DIGITS = /^\p{N}+$/u;
/** "l'", "d'" and similar at the start of a word. */
const ELISION = /^\p{L}['’](?=\p{L})/u;
/** A possessive at the end of a word: 's, ’s or a bare apostrophe. */
const POSSESSIVE = /['’]s?$/iu;

export function generateAcronym(
  organization: string | null | undefined,
): string | undefined {
  const name = (organization ?? "").trim();
  if (!name) {
    return undefined;
  }
  const words = name
    .split(/\s+/)
    .map(cleanWord)
    .filter((word) => word && !JOINING_WORDS.has(word.toLowerCase()))
    .filter((word) => !DIGITS.test(word));
  if (!words.length) {
    return undefined;
  }
  const shouted = words.length > 1 && words.every(isCapitals);

  let acronym = "";
  for (const word of words) {
    if (!shouted && isCapitals(word) && letterCount(word) >= 2) {
      acronym += word.replace(/-/g, "");
    } else {
      const first = [...word].find((char) => LETTER.test(char));
      acronym += first ? first.toUpperCase() : "";
    }
  }
  if (letterCount(acronym) < 2 || acronym === name) {
    return undefined;
  }
  return acronym;
}

/**
 * Remove elisions, possessives and punctuation, keeping inner hyphens so a
 * hyphenated word stays one word.
 */
function cleanWord(word: string): string {
  const cleaned = word
    .replace(ELISION, "")
    .replace(POSSESSIVE, "")
    .split("-")
    .map((part) => part.replace(NOT_LETTER_OR_DIGIT, ""))
    .filter(Boolean)
    .join("-");
  return cleaned;
}

/** Whether a word has letters and all of them are capitals. */
function isCapitals(word: string): boolean {
  return (
    LETTER.test(word) &&
    word === word.toUpperCase() &&
    word !== word.toLowerCase()
  );
}

function letterCount(text: string): number {
  return [...text].filter((char) => LETTER.test(char)).length;
}
