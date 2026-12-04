/**
 * Entry points for the library interface (the item pane's Author Acronyms
 * section and the settings pane's acronym list), so the lifecycle hooks
 * need one call each.
 */

import {
  addAcronymSectionStrings,
  registerAcronymSection,
  removeAcronymSectionStrings,
  unregisterAcronymSection,
} from "./acronymSection";
import { onPrefsPaneLoad } from "./prefsAcronymList";

/** Called from onStartup, after the data layer has started. */
export function startLibraryUi(): void {
  registerAcronymSection();
}

/** Called from onMainWindowLoad for every main window. */
export function onLibraryUiWindowLoad(win: Window): void {
  addAcronymSectionStrings(win);
}

/** Called from onShutdown. */
export function stopLibraryUi(): void {
  unregisterAcronymSection();
  removeAcronymSectionStrings();
}

/**
 * Called from the settings pane's onload attribute, as in the plugin
 * template.
 */
export function onPrefsEvent(type: string, data: { window: Window }): void {
  if (type === "load") {
    onPrefsPaneLoad(data.window);
  }
}
