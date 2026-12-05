/**
 * Re-fetches the pinned upstream styles from the official CSL repository,
 * records the commit in SOURCE.json and regenerates the variants. Needs
 * network access.
 *
 *   node styles-src/update-upstream.mjs           latest commit on master
 *   node styles-src/update-upstream.mjs <sha>     a given commit
 */

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { build, sha256, UPSTREAM_DIR } from "./patch-styles.mjs";
import { SPECS } from "./specs/index.mjs";

const REPOSITORY = "https://github.com/citation-style-language/styles";
const RAW = "https://raw.githubusercontent.com/citation-style-language/styles";

/** @param {string | undefined} requested */
function resolveCommit(requested) {
  if (requested) {
    if (!/^[0-9a-f]{40}$/.test(requested)) {
      throw new Error("Give the full 40 character commit SHA");
    }
    return requested;
  }
  const output = execFileSync("git", ["ls-remote", REPOSITORY, "HEAD"], {
    encoding: "utf8",
  });
  const commit = output.split(/\s/)[0];
  if (!/^[0-9a-f]{40}$/.test(commit)) {
    throw new Error(`Unexpected git ls-remote output: ${output}`);
  }
  return commit;
}

// curl rather than fetch, because it honours the usual proxy variables.
/** @param {string} url */
const download = (url) =>
  execFileSync(
    "curl",
    ["--silent", "--show-error", "--fail", "--location", url],
    {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    },
  );

try {
  const commit = resolveCommit(process.argv[2]);
  console.log(`Fetching upstream styles at ${commit}`);
  // Styles that are not in the official repository record their own
  // `source` in SOURCE.json. They are kept as they are, not fetched.
  const previous = JSON.parse(
    readFileSync(join(UPSTREAM_DIR, "SOURCE.json"), "utf8"),
  ).files;
  /** @type {Record<string, { sha256: string, source?: string }>} */
  const files = {};
  const contents = new Map();
  for (const file of [...new Set(SPECS.map((spec) => spec.upstream))].sort()) {
    if (previous?.[file]?.source) {
      files[file] = previous[file];
      continue;
    }
    const content = download(`${RAW}/${commit}/${file}`);
    contents.set(file, content);
    files[file] = { sha256: sha256(content) };
  }
  // Write only once every download has succeeded, so a failure cannot leave
  // a mix of commits behind.
  for (const [file, content] of contents) {
    writeFileSync(join(UPSTREAM_DIR, file), content);
  }
  const source = {
    repository: REPOSITORY,
    commit,
    fetched: new Date().toISOString().slice(0, 10),
    license: "CC BY-SA 3.0",
    files,
  };
  writeFileSync(
    join(UPSTREAM_DIR, "SOURCE.json"),
    `${JSON.stringify(source, null, 2)}\n`,
  );
  build();
  console.log("Review the changes, run the tests and commit.");
} catch (error) {
  console.error(`Style update failed: ${error.message}`);
  process.exit(1);
}
