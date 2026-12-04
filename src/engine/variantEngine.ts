/**
 * Builds a citeproc-js engine from a style variant and teaches it about the
 * document's acronyms.
 *
 * The variant XML is wrapped in a throwaway Zotero.Style, so Zotero's own
 * getCiteProc sets the engine up exactly as it does for the installed
 * style. Nothing here changes the item data that Zotero itself sees or
 * stores in the document.
 */

import { createAbbreviationProvider } from "./abbreviationProvider";
import { checkFault } from "./faults";
import { itemOrganizations, type ItemFacts } from "./documentAcronyms";
import type { Variant } from "./styleVariants";

/** The plugin's per-session view of a document. */
export interface EngineState {
  variant: Variant;
  /** Document map, organization to acronym. */
  acronyms: Map<string, string>;
  /** IDs (as strings) of the items that introduce an acronym. */
  introducers: Set<string>;
  /** Item ID (as string) to its last signature, see itemSignature. */
  signatures: Map<string, string>;
  /**
   * What was read from each library item, with the key of the item data
   * it was read from (see libraryItemKey in sessionAdapter.ts).
   */
  itemCache: Map<string, { key: string; facts: ItemFacts }>;
  /** First error from a citeproc callback, handled after the update. */
  callbackError?: unknown;
}

export function createEngineState(variant: Variant): EngineState {
  return {
    variant,
    acronyms: new Map(),
    introducers: new Set(),
    signatures: new Map(),
    itemCache: new Map(),
  };
}

/**
 * Create the variant engine.
 *
 * @param state - Read on every lookup, so updating it changes what the
 *   engine renders from then on
 */
export function createVariantEngine(
  state: EngineState,
  locale: string,
  format: string,
  automaticJournalAbbreviations: boolean,
): any {
  const { variant } = state;
  const style = new (Zotero as any).Style(variant.xml);
  if (style.styleID !== variant.styleID) {
    throw new Error(
      `Variant for ${variant.styleID} declares the style ID ${style.styleID}`,
    );
  }
  const engine = style.getCiteProc(locale, format, {
    automaticJournalAbbreviations,
  });

  const onError = (error: unknown) => {
    state.callbackError ??= error;
  };

  // citeproc-js keeps its own copy of each item (a JSON clone of what
  // sys.retrieveItem returns). The introducer flag goes on that copy only,
  // because Zotero embeds the sys.retrieveItem data in the document.
  const retrieveItem = engine.retrieveItem;
  engine.retrieveItem = function (id: unknown) {
    const item = retrieveItem.call(this, id);
    try {
      checkFault("retrieveItem");
      if (item && variant.usesIntroducer && state.introducers.has(String(id))) {
        item[variant.introVariable] = "1";
      } else if (item) {
        delete item[variant.introVariable];
      }
      const keyVariable = variant.webpageKeyVariable;
      if (
        keyVariable &&
        item?.[keyVariable] &&
        item.type === "webpage" &&
        !item.publisher &&
        itemOrganizations(item).some((name) => state.acronyms.has(name))
      ) {
        delete item[keyVariable];
      }
    } catch (error) {
      onError(error);
    }
    return item;
  };

  engine.sys.getAbbreviation = createAbbreviationProvider({
    original: engine.sys.getAbbreviation,
    acronyms: () => state.acronyms,
    bibliographyForm: variant.bibliographyForm,
    onError,
  });

  return engine;
}
