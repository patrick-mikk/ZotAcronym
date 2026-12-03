import { findIntroducers } from "./acronyms";
import {
  AcronymState,
  createVariantEngine,
  organizationsWithAcronym,
} from "./engine";
import { VARIANTS } from "./variants";

/**
 * Prototype of the plugin's engine adapter, for the Phase 0 feasibility test.
 *
 * It wraps three functions on Zotero.Integration.Session, which is the code
 * path shared by Word, LibreOffice and Google Docs. Each wrapper calls the
 * original, and uninstall() restores them.
 */

const Z = Zotero as any;

/** Name of the setting saved inside each document. Values: "on" or "off". */
export const DOC_PREF = "zotAcronym";

const STATE = Symbol("zotAcronymState");

function wantsAcronyms(data: any): boolean {
  return data?.prefs?.[DOC_PREF] === "on" && data.style.styleID in VARIANTS;
}

export function installSessionAdapter(): () => void {
  const Session = Z.Integration.Session.prototype;
  const original = {
    setData: Session.setData,
    setDocPrefs: Session.setDocPrefs,
    updateCitations: Session._updateCitations,
    displayDialog: Z.Integration.displayDialog,
  };
  for (const [name, fn] of Object.entries(original)) {
    if (typeof fn !== "function") {
      throw new Error(`Zotero.Integration is missing ${name}`);
    }
  }

  // 1. Build the engine from the acronym variant when the document asks for it.
  Session.setData = async function (data: any, resetStyle: boolean) {
    const want = wantsAcronyms(data);
    const have = !!this[STATE];
    const rebuilt = await original.setData.call(
      this,
      data,
      resetStyle || want !== have,
    );
    if (rebuilt) {
      this[STATE] = undefined;
      if (want) {
        const { engine, state } = createVariantEngine(
          data.style.styleID,
          data.style.locale,
          this.outputFormat,
          data.prefs.automaticJournalAbbreviations,
        );
        engine.opt.development_extensions.wrap_url_and_doi =
          this.style.opt.development_extensions.wrap_url_and_doi;
        this[STATE] = state;
        this.style = engine;
      }
    }
    return rebuilt;
  };

  // 2. Carry the checkbox value through the Document Preferences dialog.
  let dialogIO: any;
  Z.Integration.displayDialog = function (
    url: string,
    options: any,
    io: any,
    ...rest: any[]
  ) {
    if (url.endsWith("integrationDocPrefs.xhtml")) {
      const session = Z.Integration.currentSession;
      io[DOC_PREF] = session?.data?.prefs?.[DOC_PREF];
      dialogIO = io;
    }
    return original.displayDialog.call(this, url, options, io, ...rest);
  };
  Session.setDocPrefs = async function (...args: any[]) {
    const before = this.data?.prefs?.[DOC_PREF];
    dialogIO = undefined;
    const oldData = await original.setDocPrefs.apply(this, args);
    const after = dialogIO?.[DOC_PREF];
    if (after !== undefined) {
      this.data.prefs[DOC_PREF] = after;
      if (after !== before) {
        await this.setData(this.data, true);
        this.forceUpdateAllCitations = true;
        this.rebuildCiteprocState = true;
      }
    }
    return oldData;
  };

  // 3. Before citations are formatted, work out which items introduce an
  //    acronym, and refresh the citations whose wording that changes.
  Session._updateCitations = async function (...args: any[]) {
    const state: AcronymState | undefined = this[STATE];
    if (state) {
      const indices = Object.keys(this.citationsByIndex)
        .map(Number)
        .sort((a, b) => a - b);
      const citations: string[][] = indices.map((index) =>
        this.citationsByIndex[index].citationItems.map((item: any) =>
          String(item.id),
        ),
      );
      const introducers = findIntroducers(citations, (itemID) =>
        organizationsWithAcronym(this.style.sys.retrieveItem(itemID)),
      );
      const changed = [...introducers, ...state.introducers].filter(
        (id) => introducers.has(id) !== state.introducers.has(id),
      );
      state.introducers = introducers;
      for (const itemID of changed) {
        const key = /^\d+$/.test(itemID) ? Number(itemID) : itemID;
        for (const citation of this.citationsByItemID[key] || []) {
          this.updateIndices[citation.properties.zoteroIndex] = true;
        }
      }
    }
    return original.updateCitations.apply(this, args);
  };

  return function uninstall() {
    Session.setData = original.setData;
    Session.setDocPrefs = original.setDocPrefs;
    Session._updateCitations = original.updateCitations;
    Z.Integration.displayDialog = original.displayDialog;
  };
}
