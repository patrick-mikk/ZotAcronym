import { BasicTool, unregister } from "zotero-plugin-toolkit";
import { config } from "../../package.json";

export { createZToolkit };

function createZToolkit() {
  const _ztoolkit = new ZoteroToolkit();
  initZToolkit(_ztoolkit);
  return _ztoolkit;
}

function initZToolkit(_ztoolkit: ReturnType<typeof createZToolkit>) {
  _ztoolkit.basicOptions.log.prefix = `[${config.addonName}]`;
  _ztoolkit.basicOptions.log.disableConsole = __env__ === "production";
  _ztoolkit.basicOptions.api.pluginID = config.addonID;
}

/**
 * On-demand toolkit: only the modules this plugin uses are bundled.
 * Add toolkit modules to this class as features need them.
 */
class ZoteroToolkit extends BasicTool {
  /**
   * Unregister everything created by the toolkit modules.
   */
  unregisterAll() {
    unregister(this);
  }
}
