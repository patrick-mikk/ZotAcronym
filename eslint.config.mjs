// @ts-check Let TS check this config file

import zotero from "@zotero-plugin/eslint-config";

export default zotero({
  overrides: [
    {
      // Build scripts for the style variants run in Node, not in Zotero.
      files: ["styles-src/**/*.mjs"],
      languageOptions: {
        globals: { console: "readonly", process: "readonly", URL: "readonly" },
      },
    },
  ],
});
