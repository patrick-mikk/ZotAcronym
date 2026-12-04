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
    {
      // The known acronyms generator runs in Node, not in Zotero.
      files: ["scripts/**/*.mjs"],
      languageOptions: {
        globals: {
          Buffer: "readonly",
          console: "readonly",
          fetch: "readonly",
          process: "readonly",
          setTimeout: "readonly",
          URLSearchParams: "readonly",
        },
      },
    },
  ],
});
