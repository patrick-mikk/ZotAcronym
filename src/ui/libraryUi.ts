/**
 * Entry points for the library interface (item pane row and the settings
 * pane's acronym list), so the lifecycle hooks need one call each.
 */

import {
  addItemPaneRowStrings,
  registerItemPaneRow,
  removeItemPaneRowStrings,
  unregisterItemPaneRow,
} from "./itemPaneRow";
import { onPrefsPaneLoad } from "./prefsAcronymList";

/** Called from onStartup, after the data layer has started. */
export function startLibraryUi(): void {
  registerItemPaneRow();
}

/** Called from onMainWindowLoad for every main window. */
export function onLibraryUiWindowLoad(win: Window): void {
  addItemPaneRowStrings(win);
}

/** Called from onShutdown. */
export function stopLibraryUi(): void {
  unregisterItemPaneRow();
  removeItemPaneRowStrings();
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
