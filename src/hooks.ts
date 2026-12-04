import { startDataLayer, stopDataLayer } from "./data";
import { startEngine, stopEngine } from "./engine";
import {
  startDocPrefsCheckbox,
  stopDocPrefsCheckbox,
} from "./ui/docPrefsCheckbox";
import { registerPrefsPane, unregisterPrefsPane } from "./ui/prefsPane";
import {
  onLibraryUiWindowLoad,
  onPrefsEvent,
  startLibraryUi,
  stopLibraryUi,
} from "./ui/libraryUi";
import { initLocale } from "./utils/locale";
import { createZToolkit } from "./utils/ztoolkit";

/**
 * Lifecycle hooks, called from addon/bootstrap.js.
 *
 * Hooks only dispatch. Real work lives in the modules they call, and
 * everything registered in onStartup must be undone in onShutdown so the
 * plugin can be disabled or updated without restarting Zotero.
 */

async function onStartup() {
  await Promise.all([
    Zotero.initializationPromise,
    Zotero.unlockPromise,
    Zotero.uiReadyPromise,
  ]);

  initLocale();

  // The index builds in the background, so startup does not wait for it.
  addon.api.data = startDataLayer();

  // Wraps Zotero's word processor integration. Rendering reads acronyms
  // only from the cited items' own data, not from the library index.
  addon.api.engine = await startEngine();

  await registerPrefsPane();
  startLibraryUi();

  startDocPrefsCheckbox();

  await Promise.all(
    Zotero.getMainWindows().map((win) => onMainWindowLoad(win)),
  );

  // Lets code outside the plugin, such as the test runner, see that
  // startup has finished.
  addon.data.initialized = true;
}

async function onMainWindowLoad(win: _ZoteroTypes.MainWindow): Promise<void> {
  // Create ztoolkit for every window
  addon.data.ztoolkit = createZToolkit();
  onLibraryUiWindowLoad(win);
}

async function onMainWindowUnload(_win: Window): Promise<void> {
  ztoolkit.unregisterAll();
}

function onShutdown(): void {
  stopEngine();
  delete addon.api.engine;
  stopDataLayer(addon.api.data);
  delete addon.api.data;
  unregisterPrefsPane();
  stopDocPrefsCheckbox();
  stopLibraryUi();
  ztoolkit.unregisterAll();
  addon.data.alive = false;
  // @ts-expect-error - Plugin instance is not typed
  delete Zotero[addon.data.config.addonInstance];
}

export default {
  onStartup,
  onShutdown,
  onMainWindowLoad,
  onMainWindowUnload,
  onPrefsEvent,
};
