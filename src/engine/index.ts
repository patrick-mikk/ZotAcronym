/**
 * Engine adapter entry point, exposed as `addon.api.engine`.
 *
 * startEngine loads the style variant manifest and installs the session
 * wrappers. stopEngine removes them again.
 */

import { debug, injectFault, reportError, type FaultPoint } from "./faults";
import { DOC_PREF, installSessionAdapter } from "./sessionAdapter";
import type { SessionAdapter } from "./sessionAdapter";
import { clearVariantCache, hasVariant, loadManifest } from "./styleVariants";

export { DOC_PREF, IO_AVAILABLE, IO_SETTING } from "./sessionAdapter";
export type { FaultPoint } from "./faults";

/** A snapshot of the plugin's view of one document session. */
export interface DocumentState {
  /** Organization to acronym, as used for rendering. */
  acronyms: Record<string, string>;
  /** IDs of the items that introduce an acronym. */
  introducers: string[];
}

export interface EngineApi {
  /** Whether the wrappers are installed. False if Zotero lacks a function. */
  readonly installed: boolean;
  /** Name of the per-document setting, stored as "on" or "off". */
  readonly docPref: typeof DOC_PREF;
  /** Whether a style has an acronym variant. */
  hasVariant(styleID: string): boolean;
  /**
   * The state of a document session that uses an acronym engine, or
   * undefined if the session uses Zotero's own engine.
   */
  getDocumentState(sessionID: string): DocumentState | undefined;
  /** TEST ONLY. Not for use by other code. */
  readonly testing: {
    /** Make the plugin's own code throw at a point, or stop with null. */
    injectFault(point: FaultPoint | null): void;
    /** Uninstall the wrappers, as on shutdown. */
    stop(): void;
    /** Install the wrappers again after stop(). */
    start(): Promise<void>;
  };
}

let adapter: SessionAdapter | undefined;

/** The API object. It reads the current state, so it survives restarts. */
const api: EngineApi = {
  get installed() {
    return !!adapter?.installed;
  },
  docPref: DOC_PREF,
  hasVariant,
  getDocumentState(sessionID: string) {
    const session = (Zotero as any).Integration?.sessions?.[sessionID];
    const state = adapter?.stateOf(session);
    if (!state) {
      return undefined;
    }
    return {
      acronyms: Object.fromEntries(state.acronyms),
      introducers: [...state.introducers],
    };
  },
  testing: {
    injectFault,
    stop: () => stopEngine(),
    start: async () => {
      await startEngine();
    },
  },
};

/** Load the variant manifest and install the session wrappers. */
export async function startEngine(): Promise<EngineApi> {
  stopEngine();
  try {
    await loadManifest();
  } catch (error) {
    reportError("loading variants.json; acronyms are disabled", error);
    return api;
  }
  adapter = installSessionAdapter();
  return api;
}

/** Remove the wrappers and forget cached variants. */
export function stopEngine(): void {
  injectFault(null);
  if (adapter) {
    adapter.uninstall();
    adapter = undefined;
    debug("engine stopped");
  }
  clearVariantCache();
}
