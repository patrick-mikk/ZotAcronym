import { organizationAuthors, parseAcronyms } from "./acronyms";
import { BIBLIOGRAPHY_FORMS, INTRO_VARIABLE, VARIANTS } from "./variants";

const Z = Zotero as any;

export interface AcronymState {
  /** Organization name to acronym, collected from the cited items. */
  acronyms: Map<string, string>;
  /** IDs of the items that currently introduce an acronym. */
  introducers: Set<string>;
}

/**
 * Build a citation engine for the acronym variant of an installed style.
 *
 * The variant is wrapped in a throwaway Zotero.Style so that Zotero's own
 * getCiteProc sets the engine up exactly as it does for the real style.
 */
export function createVariantEngine(
  styleID: string,
  locale: string,
  format: string,
  automaticJournalAbbreviations = false,
) {
  const style = Zotero.Styles.get(styleID);
  const variant = new Z.Style(VARIANTS[styleID](style.getXML()));
  const engine = variant.getCiteProc(locale, format, {
    automaticJournalAbbreviations,
  });
  const state = attachAcronyms(engine, styleID);
  return { engine, state };
}

/**
 * Teach an engine about acronyms. Nothing here changes the item data that
 * Zotero itself sees or stores in the document.
 */
function attachAcronyms(engine: any, styleID: string): AcronymState {
  const state: AcronymState = { acronyms: new Map(), introducers: new Set() };

  // The engine keeps its own copy of each item. Mark the copy when the item
  // introduces an acronym, and collect acronyms as items pass through.
  const retrieveItem = engine.retrieveItem;
  engine.retrieveItem = function (id: string) {
    const item = retrieveItem.call(this, id);
    for (const [name, acronym] of parseAcronyms(item.note)) {
      state.acronyms.set(name, acronym);
    }
    if (state.introducers.has(String(id))) {
      item[INTRO_VARIABLE] = "1";
    } else {
      delete item[INTRO_VARIABLE];
    }
    return item;
  };

  // Answer the engine's short-name lookups for organizations, and pass
  // everything else on to Zotero's own handler (journal abbreviations).
  const bibliographyForm = BIBLIOGRAPHY_FORMS[styleID];
  const getAbbreviation = engine.sys.getAbbreviation;
  engine.sys.getAbbreviation = function (
    listName: string,
    abbreviations: any,
    jurisdiction: string,
    category: string,
    key: string,
  ) {
    const acronym = state.acronyms.get(key);
    const isShortName = category === "institution-part";
    const isBibliographyName =
      category === "institution-entire" && !!bibliographyForm;
    if (acronym && (isShortName || isBibliographyName)) {
      if (!abbreviations[jurisdiction]) {
        abbreviations[jurisdiction] = new Z.CiteProc.CSL.AbbreviationSegments();
      }
      abbreviations[jurisdiction][category][key] = isShortName
        ? acronym
        : bibliographyForm(key, acronym);
      return jurisdiction;
    }
    return getAbbreviation?.call(
      this,
      listName,
      abbreviations,
      jurisdiction,
      category,
      key,
    );
  };

  return state;
}

/** The organizations of an item that have an acronym. */
export function organizationsWithAcronym(cslItem: any): string[] {
  const acronyms = parseAcronyms(cslItem?.note);
  return organizationAuthors(cslItem).filter((name) => acronyms.has(name));
}
