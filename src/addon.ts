import { config } from "../package.json";
import type { DataApi } from "./data";
import type { EngineApi } from "./engine";
import hooks from "./hooks";
import { createZToolkit } from "./utils/ztoolkit";

class Addon {
  public data: {
    alive: boolean;
    config: typeof config;
    env: "development" | "production";
    initialized: boolean;
    ztoolkit: ZToolkit;
    locale?: {
      current: any;
    };
    /** ID returned by Zotero.PreferencePanes.register, kept for cleanup. */
    prefPaneID?: string;
  };
  // Lifecycle hooks
  public hooks: typeof hooks;
  // APIs, for other parts of the plugin and for tests
  public api: {
    /** Acronym data layer, set in onStartup. */
    data?: DataApi;
    /** Engine adapter for word processor citations, set in onStartup. */
    engine?: EngineApi;
  };

  constructor() {
    this.data = {
      alive: true,
      config,
      env: __env__,
      initialized: false,
      ztoolkit: createZToolkit(),
    };
    this.hooks = hooks;
    this.api = {};
  }
}

export default Addon;
