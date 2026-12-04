/**
 * Generates the style variants and their manifest from the pinned upstream
 * styles. Works offline.
 *
 *   node styles-src/patch-styles.mjs          write addon/content/styles/
 *   node styles-src/patch-styles.mjs --check  fail if the committed files
 *                                             differ from a fresh build
 */

import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { generateVariant, headerComment, manifest } from "./lib/patch.mjs";
import { SPECS } from "./specs/index.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
export const UPSTREAM_DIR = join(ROOT, "styles-src", "upstream");
const OUTPUT_DIR = join(ROOT, "addon", "content", "styles");
const MANIFEST = "variants.json";

/** @param {string} text */
export const sha256 = (text) =>
  createHash("sha256").update(text, "utf8").digest("hex");

/**
 * Build every output file in memory.
 *
 * @returns {Map<string, string>} Output file name to content.
 */
function generate() {
  const source = JSON.parse(
    readFileSync(join(UPSTREAM_DIR, "SOURCE.json"), "utf8"),
  );
  /** @type {Map<string, string>} */
  const outputs = new Map();
  for (const spec of SPECS) {
    const upstream = readFileSync(join(UPSTREAM_DIR, spec.upstream), "utf8");
    // The variant's header names the pinned commit, so an upstream copy that
    // was edited by hand would make that claim false.
    if (sha256(upstream) !== source.files?.[spec.upstream]?.sha256) {
      throw new Error(
        `${spec.upstream} does not match the checksum in SOURCE.json. ` +
          `Upstream copies must stay unmodified; use "npm run styles:update".`,
      );
    }
    if (outputs.has(spec.file)) {
      throw new Error(`Two specs write ${spec.file}`);
    }
    outputs.set(
      spec.file,
      generateVariant(upstream, spec, headerComment(spec, source)),
    );
  }
  outputs.set(MANIFEST, `${manifest(SPECS)}\n`);
  return outputs;
}

function check() {
  const outputs = generate();
  const problems = [];
  for (const [file, content] of outputs) {
    let committed;
    try {
      committed = readFileSync(join(OUTPUT_DIR, file), "utf8");
    } catch {
      problems.push(`${file} is missing`);
      continue;
    }
    if (committed !== content) {
      problems.push(`${file} differs from a fresh build`);
    }
  }
  for (const file of readdirSync(OUTPUT_DIR)) {
    if (!outputs.has(file)) {
      problems.push(`${file} is not produced by any spec`);
    }
  }
  const where = relative(ROOT, OUTPUT_DIR);
  if (problems.length) {
    console.error(`Style variants in ${where} are out of date:`);
    for (const problem of problems) console.error(`  ${problem}`);
    console.error('Run "npm run styles:build" and commit the result.');
    process.exit(1);
  }
  console.log(`Style variants in ${where} are up to date.`);
}

export function build() {
  for (const [file, content] of generate()) {
    writeFileSync(join(OUTPUT_DIR, file), content);
    console.log(`Wrote ${relative(ROOT, join(OUTPUT_DIR, file))}`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv.includes("--check")) {
      check();
    } else {
      build();
    }
  } catch (error) {
    console.error(`Style generation failed: ${error.message}`);
    process.exit(1);
  }
}
