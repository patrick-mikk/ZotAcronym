import { config } from "../../package.json";
import { getString } from "../utils/locale";

/** Fixed pane ID, so tests and links can open the pane directly. */
export const PREFS_PANE_ID = `${config.addonRef}-prefpane`;

/**
 * Add the ZotAcronym pane to Zotero's settings. Its script part is in
 * prefsAcronymList.ts, started from the pane's onload attribute.
 */
export async function registerPrefsPane() {
  addon.data.prefPaneID = await Zotero.PreferencePanes.register({
    pluginID: addon.data.config.addonID,
    id: PREFS_PANE_ID,
    src: rootURI + "content/preferences.xhtml",
    stylesheets: [rootURI + "content/preferences.css"],
    label: getString("prefs-title"),
    // Single-colour icon that takes the sidebar's text colour, like
    // Zotero's own pane icons, so it follows light, dark and selected states.
    image: `chrome://${addon.data.config.addonRef}/content/icons/pane.svg`,
  });
}

/**
 * Remove the pane again, so the plugin can be disabled without a restart.
 */
export function unregisterPrefsPane() {
  if (addon.data.prefPaneID) {
    Zotero.PreferencePanes.unregister(addon.data.prefPaneID);
    addon.data.prefPaneID = undefined;
  }
}
