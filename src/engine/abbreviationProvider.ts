/**
 * Answers citeproc-js short-name lookups for organizations.
 *
 * citeproc-js asks the host through `sys.getAbbreviation` every time it
 * renders an `<institution>` element: category `institution-part` for the
 * short form ("WHO") and, for `<institution form="short"/>`, first
 * `institution-entire` for the whole name. Answers are written into the
 * `abbreviations` object it passes in, which is the engine's
 * `transform.abbrevs` cache, and read back from there right after the call.
 *
 * Because citeproc-js calls this before every read of those two categories,
 * the provider also removes entries it wrote earlier when an organization
 * has lost its acronym, so the engine never reads a stale cached value.
 */

import { checkFault } from "./faults";

/** The citeproc-js `sys.getAbbreviation` signature. */
export type GetAbbreviation = (
  listName: string,
  abbreviations: any,
  jurisdiction: string,
  category: string,
  key: string,
) => string | undefined | void;

const SHORT_CATEGORY = "institution-part";
const ENTIRE_CATEGORY = "institution-entire";

/** Fill a bibliography form such as "{short} ({long})". */
export function fillBibliographyForm(
  form: string,
  long: string,
  short: string,
): string {
  // A replacer function, so "$" in names is not treated as a pattern.
  return form.replace(/\{short\}|\{long\}/g, (placeholder) =>
    placeholder === "{short}" ? short : long,
  );
}

export interface ProviderOptions {
  /** Zotero's own handler, if the engine had one (journal abbreviations). */
  original: GetAbbreviation | undefined;
  /** The current document map, organization to acronym. */
  acronyms: () => ReadonlyMap<string, string>;
  /** The variant's bibliography form, if it has one. */
  bibliographyForm?: string;
  /** Called when the provider's own code fails. */
  onError: (error: unknown) => void;
}

/**
 * The plugin's answer for a lookup, or undefined to leave it to Zotero.
 * Exported for tests of the pure part.
 */
export function answerFor(
  acronyms: ReadonlyMap<string, string>,
  bibliographyForm: string | undefined,
  category: string,
  key: string,
): string | undefined {
  const acronym = acronyms.get(key.trim());
  if (!acronym) {
    return undefined;
  }
  if (category === SHORT_CATEGORY) {
    return acronym;
  }
  if (category === ENTIRE_CATEGORY && bibliographyForm) {
    return fillBibliographyForm(bibliographyForm, key.trim(), acronym);
  }
  return undefined;
}

/** Create the `sys.getAbbreviation` replacement for one engine. */
export function createAbbreviationProvider(
  options: ProviderOptions,
): GetAbbreviation {
  const { original, acronyms, bibliographyForm, onError } = options;
  // Entries this provider wrote, as "jurisdiction\ncategory\nkey".
  const written = new Set<string>();

  return function getAbbreviation(
    this: unknown,
    listName,
    abbreviations,
    jurisdiction,
    category,
    key,
  ) {
    if (category === SHORT_CATEGORY || category === ENTIRE_CATEGORY) {
      try {
        checkFault("getAbbreviation");
        const id = `${jurisdiction}\n${category}\n${key}`;
        const value = answerFor(acronyms(), bibliographyForm, category, key);
        if (value !== undefined) {
          if (!abbreviations[jurisdiction]) {
            abbreviations[jurisdiction] = new (
              Zotero as any
            ).CiteProc.CSL.AbbreviationSegments();
          }
          if (!abbreviations[jurisdiction][category]) {
            abbreviations[jurisdiction][category] = {};
          }
          abbreviations[jurisdiction][category][key] = value;
          written.add(id);
          return jurisdiction;
        }
        if (written.has(id)) {
          // The organization lost its acronym: drop the cached answer.
          delete abbreviations[jurisdiction]?.[category]?.[key];
          written.delete(id);
        }
      } catch (error) {
        onError(error);
      }
    }
    return original?.call(
      this,
      listName,
      abbreviations,
      jurisdiction,
      category,
      key,
    );
  };
}
