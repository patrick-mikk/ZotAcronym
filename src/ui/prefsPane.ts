import { getString } from "../utils/locale";

/**
 * Add the ZotAcronym pane to Zotero's settings.
 */
export async function registerPrefsPane() {
  addon.data.prefPaneID = await Zotero.PreferencePanes.register({
    pluginID: addon.data.config.addonID,
    src: rootURI + "content/preferences.xhtml",
    label: getString("prefs-title"),
    image: `chrome://${addon.data.config.addonRef}/content/icons/favicon.png`,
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
