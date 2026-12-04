import { readFileSync } from "node:fs";
import { defineConfig } from "zotero-plugin-scaffold";
import pkg from "./package.json";

export default defineConfig({
  source: ["src", "addon"],
  dist: ".scaffold/build",
  name: pkg.config.addonName,
  xpiName: pkg.config.addonRef,
  id: pkg.config.addonID,
  namespace: pkg.config.addonRef,
  updateURL: `https://github.com/{{owner}}/{{repo}}/releases/download/release/${
    pkg.version.includes("-") ? "update-beta.json" : "update.json"
  }`,
  xpiDownloadLink:
    "https://github.com/{{owner}}/{{repo}}/releases/download/v{{version}}/{{xpiName}}.xpi",

  build: {
    assets: ["addon/**/*.*"],
    define: {
      ...pkg.config,
      author: pkg.author,
      description: pkg.description,
      homepage: pkg.homepage,
      buildVersion: pkg.version,
      buildTime: "{{buildTime}}",
    },
    prefs: {
      prefix: pkg.config.prefsPrefix,
    },
    esbuildOptions: [
      {
        entryPoints: ["src/index.ts"],
        define: {
          __env__: `"${process.env.NODE_ENV}"`,
        },
        bundle: true,
        target: "firefox115",
        outfile: `.scaffold/build/addon/content/scripts/${pkg.config.addonRef}.js`,
      },
    ],
  },

  release: {
    // Release notes come from CHANGELOG.md, not from the commit list.
    changelog: (ctx) => changelogSection(ctx.version),
  },

  test: {
    waitForPlugin: `() => Zotero.${pkg.config.addonInstance}.data.initialized`,
  },

  // If you need to see a more detailed log, uncomment the following line:
  // logLevel: "trace",
});

/**
 * The CHANGELOG.md section for a version, used as the GitHub release notes.
 * A pre-release such as 0.1.0-beta.1 uses its own section if there is one,
 * otherwise the section of the version it leads to (0.1.0).
 */
function changelogSection(version: string): string {
  const link = `See [CHANGELOG.md](${pkg.homepage.replace(
    /#.*$/,
    "",
  )}/blob/v${version}/CHANGELOG.md).`;
  let text: string;
  try {
    text = readFileSync("CHANGELOG.md", "utf8");
  } catch {
    return link;
  }
  for (const wanted of [version, version.replace(/-.*$/, "")]) {
    const lines = text.split(/\r?\n/);
    const start = lines.findIndex((line) => line.startsWith(`## [${wanted}]`));
    if (start < 0) {
      continue;
    }
    const end = lines.findIndex((line, i) => i > start && /^## /.test(line));
    const body = lines
      .slice(start + 1, end < 0 ? undefined : end)
      .filter((line) => !/^\[[^\]]+\]: /.test(line))
      .join("\n")
      .trim();
    if (body) {
      return `${body}\n\n${link}`;
    }
  }
  return link;
}
