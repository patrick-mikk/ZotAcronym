/**
 * Error reporting for the engine adapter, and a test-only switch that makes
 * the plugin's own code throw at a chosen point.
 *
 * Every wrapper catches errors from the plugin's code, reports them here and
 * falls back to Zotero's own behaviour, so a ZotAcronym bug never blocks
 * citing.
 */

/** Places in the plugin's own code where a test can force an error. */
export type FaultPoint =
  | "setData"
  | "setDocPrefs"
  | "updateCitations"
  | "retrieveItem"
  | "getAbbreviation";

let injected: FaultPoint | null = null;

/** TEST ONLY: make the plugin's code throw at `point`, or stop with null. */
export function injectFault(point: FaultPoint | null): void {
  injected = point;
}

/** Throw if a test asked for an error at this point. */
export function checkFault(point: FaultPoint): void {
  if (injected === point) {
    throw new Error(`ZotAcronym test fault at ${point}`);
  }
}

/** Log a message to Zotero's debug output. */
export function debug(message: string): void {
  Zotero.debug(`ZotAcronym: ${message}`);
}

/** Report an error from the plugin's own code. */
export function reportError(where: string, error: unknown): void {
  debug(`error in ${where}, falling back to Zotero's behaviour: ${error}`);
  Zotero.logError(
    error instanceof Error
      ? error
      : new Error(`ZotAcronym: ${where}: ${String(error)}`),
  );
}
