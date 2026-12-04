/**
 * The only module that wraps Zotero internals.
 *
 * It wraps four methods of Zotero.Integration.Session, the code shared by
 * Word, LibreOffice and Google Docs:
 *
 * - `setData` builds the engine from our style variant when the document's
 *   setting is "on" and the style has a variant. Otherwise Zotero's own
 *   engine is used, unchanged.
 * - `setDocPrefs` carries the per-document setting through the Document
 *   Preferences dialog (by hooking Zotero.Integration.displayDialog for the
 *   duration of the call) and rebuilds when it changes.
 * - `_updateCitations` works out the document's acronyms and introducers
 *   before citations are formatted, and marks the citations whose wording
 *   that changes for refresh.
 * - `restoreProcessorState` does the same before Zotero re-registers every
 *   citation with the engine, so that is not needed twice.
 *
 * Errors from our own code are logged and Zotero's behaviour is used
 * instead. Errors thrown by Zotero's functions propagate unchanged.
 */

import { getPref } from "../utils/prefs";
import {
  changedOrganizations,
  itemFacts,
  itemSignature,
  mergeAcronyms,
  type ItemFacts,
} from "./documentAcronyms";
import { checkFault, debug, reportError } from "./faults";
import { findIntroducers } from "./firstMention";
import { getVariant, type Variant } from "./styleVariants";
import {
  createEngineState,
  createVariantEngine,
  type EngineState,
} from "./variantEngine";

/** Name of the setting saved in each document. Values: "on" or "off". */
export const DOC_PREF = "zotAcronym";

/**
 * Dialog contract for the Document Preferences dialog
 * (integrationDocPrefs.xhtml). Before the dialog opens, the adapter always
 * sets these on its `io` object:
 *
 * - `io.zotAcronym`: "on" or "off", the document's current value, or for a
 *   new document the default from the `defaultEnabled` preference.
 * - `io.zotAcronymAvailable`: true, since the adapter is installed. The
 *   dialog decides per style, when it renders, whether to show the option
 *   (see EngineApi.hasVariant), because the style can change in the dialog.
 *
 * After the dialog closes, `io.zotAcronym` is read back. Only "on" and "off"
 * count; any other value leaves the setting unchanged.
 */
export const IO_SETTING = DOC_PREF;
export const IO_AVAILABLE = "zotAcronymAvailable";

const DOC_PREFS_DIALOG = "integrationDocPrefs.xhtml";

/** Present on a session whose engine is one of ours. */
const STATE = Symbol("zotAcronymState");
/** Present on a session where our code failed; it stays on Zotero's engine. */
const FAILED = Symbol("zotAcronymFailed");

const Z = Zotero as any;

type AnyFunction = (this: any, ...args: any[]) => any;

export interface SessionAdapter {
  /** Whether the wrappers are in place. */
  installed: boolean;
  /** Our state for a session, if it uses one of our engines. */
  stateOf(session: any): EngineState | undefined;
  /** Restore Zotero's functions and drop sessions using our engines. */
  uninstall(): void;
}

/** Only "on" enables the feature. */
function isOn(value: unknown): boolean {
  return value === "on";
}

/** Read a setting back from the dialog: "on", "off", or undefined. */
function readSetting(value: unknown): "on" | "off" | undefined {
  return value === "on" || value === "off" ? value : undefined;
}

/** Feature detection: the names of the Zotero functions that are missing. */
function missingFunctions(): string[] {
  const checks: Record<string, unknown> = {
    "Zotero.Integration.Session.prototype.setData":
      Z.Integration?.Session?.prototype?.setData,
    "Zotero.Integration.Session.prototype.setDocPrefs":
      Z.Integration?.Session?.prototype?.setDocPrefs,
    "Zotero.Integration.Session.prototype._updateCitations":
      Z.Integration?.Session?.prototype?._updateCitations,
    "Zotero.Integration.Session.prototype.restoreProcessorState":
      Z.Integration?.Session?.prototype?.restoreProcessorState,
    "Zotero.Integration.displayDialog": Z.Integration?.displayDialog,
    "Zotero.Style": Z.Style,
    "Zotero.CiteProc.CSL.AbbreviationSegments":
      Z.CiteProc?.CSL?.AbbreviationSegments,
  };
  return Object.keys(checks).filter(
    (name) => typeof checks[name] !== "function",
  );
}

/** Replace a method, remembering the original for uninstall. */
function patchMethod(target: any, name: string, wrapper: AnyFunction) {
  const original = target[name];
  target[name] = wrapper;
  return {
    restore() {
      if (target[name] === wrapper) {
        target[name] = original;
      } else {
        // Someone wrapped it after us. Removing our wrapper would remove
        // theirs too, so ours stays and passes calls straight through.
        debug(`${name} was wrapped again by other code; left as pass-through`);
      }
    },
  };
}

/**
 * Hook the Document Preferences dialog for one setDocPrefs call: give it the
 * current setting and keep its `io` object to read the answer back.
 *
 * It wraps whatever displayDialog is current at call time, so it composes
 * with other code (and test stubs) that replaced displayDialog. Integration
 * commands run one at a time, so there is never more than one hook.
 */
function hookDocPrefsDialog(initial: "on" | "off") {
  const integration = Z.Integration;
  const current: AnyFunction = integration.displayDialog;
  const hook = { io: undefined as any, remove };
  let removed = false;
  const wrapper = function (
    this: any,
    url: unknown,
    options: unknown,
    io: any,
    ...rest: unknown[]
  ) {
    if (
      !removed &&
      io &&
      typeof url === "string" &&
      url.endsWith(DOC_PREFS_DIALOG)
    ) {
      try {
        io[IO_SETTING] = initial;
        io[IO_AVAILABLE] = true;
        hook.io = io;
      } catch (error) {
        reportError("displayDialog", error);
      }
    }
    return current.call(this, url, options, io, ...rest);
  };
  integration.displayDialog = wrapper;
  function remove() {
    removed = true;
    if (integration.displayDialog === wrapper) {
      integration.displayDialog = current;
    }
  }
  return hook;
}

/** What the plugin needs to know about the cited items of a document. */
interface DocumentItems {
  /** Item IDs of each citation, in document order. */
  citations: string[][];
  /** Every item ID: cited in document order, then uncited. */
  allItems: string[];
  /** Items the engine already knows from earlier commands. */
  registeredItems: Set<string>;
  /** What the plugin reads from an item, see itemFacts. */
  facts(id: string): ItemFacts;
}

const NO_FACTS: ItemFacts = { organizations: [], acronyms: new Map() };

/**
 * A string that changes whenever a library item's data that itemFacts
 * depends on may have changed: its type, creators and Extra field, which
 * is where Zotero takes the CSL `note` and any CSL name overrides from.
 * Undefined for items that are not in the library (their data comes from
 * the document, and reading it is cheap) or cannot be read.
 */
function libraryItemKey(id: string): string | undefined {
  if (!/^\d+$/.test(id)) {
    return undefined;
  }
  try {
    const item = Zotero.Items.get(Number(id)) as Zotero.Item | false;
    if (!item) {
      return undefined;
    }
    return JSON.stringify([
      item.itemTypeID,
      item.getCreators(),
      item.getField("extra"),
    ]);
  } catch {
    return undefined;
  }
}

function readDocument(session: any, state: EngineState): DocumentItems {
  const indices = Object.keys(session.citationsByIndex || {})
    .map(Number)
    .filter((index) => session.citationsByIndex[index])
    .sort((a, b) => a - b);
  const citations: string[][] = [];
  const allItems: string[] = [];
  const seen = new Set<string>();
  const registeredItems = new Set<string>();
  const add = (id: string) => {
    if (!seen.has(id)) {
      seen.add(id);
      allItems.push(id);
    }
  };
  for (const index of indices) {
    const ids: string[] = (
      session.citationsByIndex[index].citationItems || []
    ).map((citationItem: any) => String(citationItem.id));
    citations.push(ids);
    ids.forEach(add);
    if (!session.newIndices?.[index]) {
      ids.forEach((id) => registeredItems.add(id));
    }
  }
  const uncited = session.bibliography?.uncitedItemIDs;
  for (const id of uncited ? Array.from<unknown>(uncited.values()) : []) {
    add(String(id));
    registeredItems.add(String(id));
  }

  // Facts read during this update, and the cache kept between updates.
  // Converting a library item to CSL JSON is the costly part, so it is
  // done again only when the item's key changes.
  const current = new Map<string, ItemFacts>();
  const facts = (id: string) => {
    let result = current.get(id);
    if (result) {
      return result;
    }
    const key = libraryItemKey(id);
    const cached = key === undefined ? undefined : state.itemCache.get(id);
    if (cached && cached.key === key) {
      result = cached.facts;
    } else {
      let item;
      try {
        // The same data Zotero embeds in the document: library items are
        // converted from the database, missing ones come from the document.
        item = session.style.sys.retrieveItem(id);
      } catch {
        item = undefined;
      }
      result = item ? itemFacts(item) : NO_FACTS;
      if (key === undefined) {
        state.itemCache.delete(id);
      } else {
        state.itemCache.set(id, { key, facts: result });
      }
    }
    current.set(id, result);
    return result;
  };
  return { citations, allItems, registeredItems, facts };
}

/**
 * Update a session's acronym state before its citations are formatted, and
 * mark the citations whose wording changes for refresh.
 *
 * @param rebuild - Re-registers every cited item with the engine, which a
 *   change to the acronym map needs. Null when Zotero is about to do that
 *   itself (see the restoreProcessorState wrapper).
 */
function prepareUpdate(
  session: any,
  state: EngineState,
  rebuild: (() => void) | null,
): void {
  checkFault("updateCitations");
  const { variant } = state;
  const document = readDocument(session, state);
  const acronyms = mergeAcronyms(
    document.allItems.map((id) => document.facts(id).acronyms),
  );
  const organizationsOf = (id: string) => document.facts(id).organizations;
  const introducers = variant.usesIntroducer
    ? findIntroducers(
        document.citations,
        (id) => organizationsOf(id).filter((name) => acronyms.has(name)),
        variant.introducerScope,
      )
    : new Set<string>();

  const changedItems: string[] = [];
  const signatures = new Map<string, string>();
  for (const id of document.allItems) {
    const signature = itemSignature(
      organizationsOf(id),
      acronyms,
      introducers.has(id),
    );
    signatures.set(id, signature);
    if (signature !== (state.signatures.get(id) ?? "")) {
      changedItems.push(id);
    }
  }

  const changed = changedOrganizations(state.acronyms, acronyms);
  // Sort keys and disambiguation are worked out when the engine registers
  // an item, so items it already knows must be registered again.
  const needsRebuild =
    changed.size > 0 &&
    [...document.registeredItems].some((id) =>
      organizationsOf(id).some((name) => changed.has(name)),
    );

  state.acronyms = acronyms;
  state.introducers = introducers;
  state.signatures = signatures;

  if (needsRebuild) {
    if (rebuild) {
      debug("document acronyms changed; re-registering cited items");
      rebuild();
    }
    markAllForUpdate(session);
  } else {
    for (const id of changedItems) {
      for (const citation of session.citationsByItemID?.[id] || []) {
        const index = citation?.properties?.zoteroIndex;
        if (index !== undefined && session.citationsByIndex[index]) {
          session.updateIndices[index] = true;
        }
      }
    }
  }
  if (changed.size > 0 && variant.bibliographyForm) {
    session.bibliographyHasChanged = true;
  }
}

/** Mark every citation that is not new for reformatting. */
function markAllForUpdate(session: any): void {
  for (const index of Object.keys(session.citationsByIndex || {})) {
    if (session.citationsByIndex[index] && !session.newIndices?.[index]) {
      session.updateIndices[index] = true;
    }
  }
}

export function installSessionAdapter(): SessionAdapter {
  const missing = missingFunctions();
  if (missing.length) {
    const message =
      "ZotAcronym: Zotero's integration code has changed, so acronyms are " +
      `disabled. Missing: ${missing.join(", ")}`;
    Zotero.debug(message);
    Zotero.logError(new Error(message));
    return {
      installed: false,
      stateOf: () => undefined,
      uninstall() {},
    };
  }

  const Session = Z.Integration.Session.prototype;
  const original = {
    setData: Session.setData as AnyFunction,
    setDocPrefs: Session.setDocPrefs as AnyFunction,
    updateCitations: Session._updateCitations as AnyFunction,
    restoreProcessorState: Session.restoreProcessorState as AnyFunction,
  };
  let active = true;

  /** Switch a session back to Zotero's engine after our code failed. */
  async function fallBackToStock(session: any, where: string, error: unknown) {
    reportError(where, error);
    session[STATE] = undefined;
    session[FAILED] = true;
    await original.setData.call(session, session.data, true);
    session.restoreProcessorState();
    markAllForUpdate(session);
    session.bibliographyHasChanged = true;
  }

  async function wantedVariant(
    session: any,
    data: any,
  ): Promise<Variant | undefined> {
    checkFault("setData");
    if (session[FAILED] || !isOn(data?.prefs?.[DOC_PREF])) {
      return undefined;
    }
    return getVariant(data?.style?.styleID);
  }

  const setData = async function (this: any, ...args: any[]) {
    if (!active) {
      return original.setData.apply(this, args);
    }
    const [data, resetStyle] = args;
    let variant: Variant | undefined;
    try {
      variant = await wantedVariant(this, data);
    } catch (error) {
      reportError("setData", error);
      this[FAILED] = true;
      variant = undefined;
    }
    const want = !!variant;
    const have = !!this[STATE];
    // Force a rebuild when switching between our engine and Zotero's.
    const rebuilt = await original.setData.call(
      this,
      data,
      resetStyle || want !== have,
    );
    if (rebuilt) {
      this[STATE] = undefined;
      if (variant) {
        try {
          const state = createEngineState(variant);
          const engine = createVariantEngine(
            state,
            data.style.locale,
            this.outputFormat,
            !!data.prefs.automaticJournalAbbreviations,
          );
          engine.opt.development_extensions.wrap_url_and_doi =
            this.style.opt.development_extensions.wrap_url_and_doi;
          this.style = engine;
          this[STATE] = state;
          debug(`using the acronym variant of ${variant.styleID}`);
        } catch (error) {
          // Zotero's engine, built by the original setData, stays.
          reportError("setData", error);
          this[FAILED] = true;
        }
      }
    }
    return rebuilt;
  };

  const setDocPrefs = async function (this: any, ...args: any[]) {
    if (!active) {
      return original.setDocPrefs.apply(this, args);
    }
    let hook: ReturnType<typeof hookDocPrefsDialog> | undefined;
    let before: unknown;
    // What the document does now: no setting means off.
    let effective: "on" | "off" = "off";
    let isNew = false;
    try {
      checkFault("setDocPrefs");
      before = this.data?.prefs?.[DOC_PREF];
      // Zotero shows this dialog for a new document before it has any
      // preferences, so a missing field type means a new document.
      isNew = !this.data?.prefs?.fieldType;
      effective = readSetting(before) ?? "off";
      const initial =
        readSetting(before) ??
        (isNew && getPref("defaultEnabled") ? "on" : "off");
      hook = hookDocPrefsDialog(initial);
    } catch (error) {
      reportError("setDocPrefs", error);
      hook?.remove();
      hook = undefined;
    }

    let oldData;
    try {
      oldData = await original.setDocPrefs.apply(this, args);
    } finally {
      hook?.remove();
    }

    if (hook?.io && !hook.io.exportDocument) {
      try {
        const after = readSetting(hook.io[IO_SETTING]);
        // A new document always records the answer. An existing one is
        // written only when the answer changes, so a document that never
        // had the setting stays untouched.
        if (after !== undefined && (after !== effective || isNew)) {
          this.data.prefs[DOC_PREF] = after;
          if (isOn(after) !== isOn(before)) {
            delete this[FAILED];
            await this.setData(this.data, true);
            this.forceUpdateAllCitations = true;
            this.rebuildCiteprocState = true;
          }
        }
      } catch (error) {
        reportError("setDocPrefs", error);
      }
    }
    return oldData;
  };

  const updateCitations = async function (this: any, ...args: any[]) {
    const state: EngineState | undefined = this[STATE];
    if (!active || !state) {
      return original.updateCitations.apply(this, args);
    }
    try {
      prepareUpdate(this, state, () =>
        original.restoreProcessorState.call(this),
      );
    } catch (error) {
      await fallBackToStock(this, "_updateCitations", error);
      return original.updateCitations.apply(this, args);
    }
    const result = await original.updateCitations.apply(this, args);
    if (state.callbackError !== undefined) {
      // A citeproc callback of ours failed during formatting. Format again
      // with Zotero's engine so the document gets standard output.
      await fallBackToStock(this, "engine callback", state.callbackError);
      return original.updateCitations.apply(this, args);
    }
    return result;
  };

  /**
   * Zotero re-registers every citation with the engine here, at the end of
   * updateFromDocument, when the engine is new or a command forces it (a
   * new session, Document Preferences, Refresh in delayed mode). Working
   * out the acronyms first means the engine registers items with them, so
   * _updateCitations does not have to register everything a second time.
   * If this fails, the _updateCitations wrapper runs the same code again
   * and falls back there.
   */
  const restoreProcessorState = function (this: any, ...args: any[]) {
    const state: EngineState | undefined = this[STATE];
    if (active && state) {
      try {
        prepareUpdate(this, state, null);
      } catch (error) {
        reportError("restoreProcessorState", error);
      }
    }
    return original.restoreProcessorState.apply(this, args);
  };

  const patches = [
    patchMethod(Session, "setData", setData),
    patchMethod(Session, "setDocPrefs", setDocPrefs),
    patchMethod(Session, "_updateCitations", updateCitations),
    patchMethod(Session, "restoreProcessorState", restoreProcessorState),
  ];
  debug("engine adapter installed");

  return {
    installed: true,
    stateOf(session: any) {
      return session?.[STATE];
    },
    uninstall() {
      active = false;
      patches.forEach((patch) => patch.restore());
      // Drop cached sessions that use our engines, so the next command
      // reads the document again and builds Zotero's own engine.
      const sessions = Z.Integration?.sessions || {};
      for (const sessionID of Object.keys(sessions)) {
        if (sessions[sessionID]?.[STATE]) {
          delete sessions[sessionID];
        }
      }
      debug("engine adapter removed");
    },
  };
}
