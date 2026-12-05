/**
 * Applies a style spec to an upstream CSL file.
 *
 * Elements are located with the offset-aware scanner in `xml.mjs` and the
 * edits are spliced in as text, so every byte outside the patched macros
 * stays identical to upstream. Any surprise in the upstream structure is an
 * error, because a silently wrong variant would put wrong citations into
 * people's documents.
 */

import { assertWellFormed, descendants, scan } from "./xml.mjs";

/** Item variable the plugin sets on the engine's copy of introducing items. */
export const INTRO_VARIABLE = "zotacronym-intro";

/**
 * @typedef {object} NameSelector
 * @property {string} [element] Element to match, `name` by default.
 * @property {Record<string, string>} attributes The element's complete
 *   attribute set. Matching is exact, so an upstream change to these
 *   elements is noticed rather than patched blindly.
 */

/**
 * Insert `insert` after each selected element of the macro.
 *
 * @typedef {object} InsertAfterPatch
 * @property {"insert-after"} operation
 * @property {string} macro
 * @property {NameSelector} select
 * @property {number} expect Number of elements `select` must match.
 * @property {string} insert
 */

/**
 * Wrap the macro body in a choose on the intro variable and
 * `position="first"`, with one copy of the body per branch, and insert
 * `intro` or `later` after each selected element of the matching copy.
 *
 * @typedef {object} IntroBranchesPatch
 * @property {"intro-branches"} operation
 * @property {string} macro
 * @property {NameSelector} select
 * @property {number} expect Number of elements `select` must match in the
 *   original body.
 * @property {string} intro
 * @property {string} later
 */

/**
 * @typedef {object} StyleSpec
 * @property {string} id Style ID. Must equal the upstream `<id>`, which the
 *   variant keeps.
 * @property {string} upstream File name in `styles-src/upstream/`.
 * @property {string} file Output file name in `addon/content/styles/`.
 * @property {boolean} usesIntroducer Whether the variant reads the intro
 *   variable, so the plugin has to work out introducing citations.
 * @property {"citation" | "first-item"} [introducerScope] Which works of
 *   the introducing citation show the long form: all works by the
 *   organization (default, for grouped author-date citations) or only the
 *   first (for note styles, which print each work separately).
 * @property {string} [bibliographyForm] Template for the engine's
 *   `institution-entire` lookup, with `{short}` and `{long}` placeholders.
 * @property {string} [webpageKeyVariable] Item variable whose presence
 *   makes upstream print its own key after the author of a webpage without
 *   a publisher. Where `bibliographyForm` already gives the key (the
 *   author is an organization with an acronym), the engine leaves this
 *   variable out of its private copy of the item, so the key is not
 *   printed twice.
 * @property {Array<InsertAfterPatch | IntroBranchesPatch>} patches
 */

/**
 * @param {string} styleFile
 * @param {string} message
 * @returns {never}
 */
function fail(styleFile, message) {
  throw new Error(`${styleFile}: ${message}`);
}

/**
 * Leading whitespace of the line an offset is on, or null when something
 * other than whitespace precedes it on that line.
 *
 * @param {string} xml
 * @param {number} offset
 */
function lineIndent(xml, offset) {
  const lineStart = xml.lastIndexOf("\n", offset - 1) + 1;
  const indent = xml.slice(lineStart, offset);
  return /^[ \t]*$/.test(indent) ? indent : null;
}

/**
 * @param {import("./xml.mjs").XmlElement} element
 * @param {NameSelector} select
 */
function matches(element, select) {
  if (element.name !== (select.element ?? "name")) return false;
  const wanted = Object.entries(select.attributes);
  return (
    element.attributes.size === wanted.length &&
    wanted.every(([key, value]) => element.attributes.get(key) === value)
  );
}

/** @param {NameSelector} select */
function describe(select) {
  const attributes = Object.entries(select.attributes)
    .map(([key, value]) => ` ${key}="${value}"`)
    .join("");
  return `<${select.element ?? "name"}${attributes}/>`;
}

/**
 * Copy `xml[from, to)` with insertions, adding `extraIndent` after every
 * line break that sits in whitespace between elements. Line breaks inside
 * attribute values or comments are left alone.
 *
 * @param {string} xml
 * @param {number} from
 * @param {number} to
 * @param {Array<{ at: number, text: string }>} inserts
 * @param {Array<[number, number]>} whitespaceText
 * @param {string} extraIndent
 */
function render(xml, from, to, inserts, whitespaceText, extraIndent) {
  /** @type {Array<{ at: number, text: string }>} */
  const edits = [...inserts];
  if (extraIndent) {
    for (const [start, end] of whitespaceText) {
      for (let i = Math.max(start, from); i < Math.min(end, to); i++) {
        if (xml[i] === "\n") edits.push({ at: i + 1, text: extraIndent });
      }
    }
  }
  edits.sort((a, b) => a.at - b.at);
  let out = "";
  let cursor = from;
  for (const edit of edits) {
    out += xml.slice(cursor, edit.at) + edit.text;
    cursor = edit.at;
  }
  return out + xml.slice(cursor, to);
}

/**
 * The text to insert after an element: on its own line with the element's
 * indentation when the element starts its line, inline otherwise.
 *
 * @param {string} xml
 * @param {import("./xml.mjs").XmlElement} element
 * @param {string} text
 * @param {string} extraIndent
 */
function insertionAfter(xml, element, text, extraIndent) {
  const indent = lineIndent(xml, element.start);
  return {
    at: element.end,
    text: indent === null ? text : `\n${indent}${extraIndent}${text}`,
  };
}

/**
 * Find the single top-level macro with this name.
 *
 * @param {string} styleFile
 * @param {import("./xml.mjs").XmlDocument} doc
 * @param {string} name
 */
function findMacro(styleFile, doc, name) {
  const found = doc.root.children.filter(
    (child) => child.name === "macro" && child.attributes.get("name") === name,
  );
  if (found.length === 0) fail(styleFile, `macro "${name}" not found`);
  if (found.length > 1) fail(styleFile, `macro "${name}" defined twice`);
  return found[0];
}

/**
 * @param {string} styleFile
 * @param {import("./xml.mjs").XmlElement} macro
 * @param {InsertAfterPatch | IntroBranchesPatch} patch
 */
function selectNames(styleFile, macro, patch) {
  const selected = descendants(macro).filter((el) => matches(el, patch.select));
  if (selected.length !== patch.expect) {
    fail(
      styleFile,
      `macro "${patch.macro}" has ${selected.length} ${describe(patch.select)} ` +
        `element(s), the spec expects ${patch.expect}. The upstream style ` +
        `has probably changed: review the macro and update the spec.`,
    );
  }
  const notEmpty = selected.find((el) => !el.selfClosing);
  if (notEmpty) {
    fail(styleFile, `macro "${patch.macro}" has a <name> with child elements`);
  }
  return selected;
}

/**
 * New text for the body of a macro patched with `intro-branches`.
 *
 * @param {string} xml
 * @param {import("./xml.mjs").XmlDocument} doc
 * @param {import("./xml.mjs").XmlElement} macro
 * @param {import("./xml.mjs").XmlElement[]} names
 * @param {IntroBranchesPatch} patch
 * @param {string} styleFile
 */
function introBranches(xml, doc, macro, names, patch, styleFile) {
  // The body runs from its first to its last non-whitespace character, so
  // comments at either end move into the branches with the elements.
  const body = xml.slice(macro.startTagEnd, macro.endTagStart);
  const leading = body.length - body.trimStart().length;
  const trailing = body.length - body.trimEnd().length;
  const bodyStart = macro.startTagEnd + leading;
  const bodyEnd = macro.endTagStart - trailing;
  if (bodyStart >= bodyEnd) fail(styleFile, `macro "${patch.macro}" is empty`);
  const macroIndent = lineIndent(xml, macro.start);
  const childIndent = lineIndent(xml, bodyStart);
  if (
    macroIndent === null ||
    childIndent === null ||
    !childIndent.startsWith(macroIndent) ||
    childIndent === macroIndent
  ) {
    fail(styleFile, `macro "${patch.macro}" is not laid out one tag per line`);
  }
  const step = childIndent.slice(macroIndent.length);
  const inner = childIndent + step + step;
  const extra = step + step;

  const branch = (/** @type {string} */ text) =>
    render(
      xml,
      bodyStart,
      bodyEnd,
      names.map((name) => insertionAfter(xml, name, text, extra)),
      doc.whitespaceText,
      extra,
    );

  const condition = `variable="${INTRO_VARIABLE}" position="first" match="all"`;
  return [
    xml.slice(macro.startTagEnd, bodyStart),
    "<choose>",
    `\n${childIndent}${step}<if ${condition}>`,
    `\n${inner}${branch(patch.intro)}`,
    `\n${childIndent}${step}</if>`,
    `\n${childIndent}${step}<else>`,
    `\n${inner}${branch(patch.later)}`,
    `\n${childIndent}${step}</else>`,
    `\n${childIndent}</choose>`,
    xml.slice(bodyEnd, macro.endTagStart),
  ].join("");
}

/**
 * The XML comment placed after the declaration of every variant.
 *
 * @param {StyleSpec} spec
 * @param {{ repository: string, commit: string }} source
 */
export function headerComment(spec, source) {
  // A style that is not in the official repository records its own source.
  const origin =
    source.files?.[spec.upstream]?.source ??
    `${source.repository} at commit ${source.commit}`;
  return (
    `<!-- Generated ZotAcronym variant of ${spec.upstream} from ` +
    `${origin}. ` +
    `It uses the citeproc-js <institution> extension and is not valid ` +
    `standard CSL: do not submit it to the official style repository. ` +
    `Do not edit by hand: change its spec in styles-src/specs/ and run ` +
    `"npm run styles:build". -->`
  );
}

/**
 * Generate a variant from upstream XML.
 *
 * @param {string} upstream
 * @param {StyleSpec} spec
 * @param {string} header XML comment from `headerComment`.
 * @returns {string}
 */
export function generateVariant(upstream, spec, header) {
  const styleFile = spec.upstream;
  assertWellFormed(upstream, styleFile);
  const doc = scan(upstream);

  if (doc.root.name !== "style") fail(styleFile, "root element is not <style>");
  const idElement = descendants(doc.root).find(
    (el) => el.name === "id" && el.parent?.name === "info",
  );
  const id = idElement
    ? upstream.slice(idElement.startTagEnd, idElement.endTagStart).trim()
    : null;
  if (id !== spec.id) {
    fail(styleFile, `style ID is ${id}, the spec says ${spec.id}`);
  }

  /** @type {Array<{ from: number, to: number, text: string, macro: string }>} */
  const replacements = [];
  for (const patch of spec.patches) {
    const macro = findMacro(styleFile, doc, patch.macro);
    if (replacements.some((r) => r.macro === patch.macro)) {
      fail(styleFile, `the spec patches macro "${patch.macro}" twice`);
    }
    const names = selectNames(styleFile, macro, patch);
    let text;
    if (patch.operation === "insert-after") {
      text = render(
        upstream,
        macro.startTagEnd,
        macro.endTagStart,
        names.map((name) => insertionAfter(upstream, name, patch.insert, "")),
        [],
        "",
      );
    } else if (patch.operation === "intro-branches") {
      text = introBranches(upstream, doc, macro, names, patch, styleFile);
    } else {
      fail(
        styleFile,
        `unknown operation ${/** @type {any} */ (patch).operation}`,
      );
    }
    replacements.push({
      from: macro.startTagEnd,
      to: macro.endTagStart,
      text,
      macro: patch.macro,
    });
  }

  if (
    !header.startsWith("<!--") ||
    !header.endsWith("-->") ||
    header.slice(4, -3).includes("--")
  ) {
    fail(
      styleFile,
      "the header must be one XML comment without a double hyphen inside",
    );
  }
  replacements.push({
    from: doc.declarationEnd,
    to: doc.declarationEnd,
    text: doc.declarationEnd ? `\n${header}` : `${header}\n`,
    macro: "",
  });

  replacements.sort((a, b) => a.from - b.from);
  let variant = "";
  let cursor = 0;
  for (const r of replacements) {
    variant += upstream.slice(cursor, r.from) + r.text;
    cursor = r.to;
  }
  variant += upstream.slice(cursor);

  verify(upstream, variant, spec, replacements);
  return variant;
}

/**
 * Independent checks on the result: it parses, the bytes outside the patched
 * macros are untouched, and a real parser sees the expected number of
 * `<institution>` elements in each patched macro.
 *
 * @param {string} upstream
 * @param {string} variant
 * @param {StyleSpec} spec
 * @param {Array<{ from: number, to: number, text: string }>} replacements
 */
function verify(upstream, variant, spec, replacements) {
  const styleFile = spec.upstream;
  const dom = assertWellFormed(variant, `variant of ${styleFile}`);

  let upstreamCursor = 0;
  let variantCursor = 0;
  for (const r of replacements) {
    const kept = upstream.slice(upstreamCursor, r.from);
    if (variant.slice(variantCursor, variantCursor + kept.length) !== kept) {
      fail(styleFile, "generated text outside the patched macros changed");
    }
    variantCursor += kept.length + r.text.length;
    upstreamCursor = r.to;
  }
  if (variant.slice(variantCursor) !== upstream.slice(upstreamCursor)) {
    fail(styleFile, "generated text outside the patched macros changed");
  }

  const macros = Array.from(dom.documentElement.childNodes).filter(
    (node) => node.nodeType === 1 && node.nodeName === "macro",
  );
  for (const patch of spec.patches) {
    const macro = /** @type {Element | undefined} */ (
      macros.find(
        (node) =>
          /** @type {Element} */ (node).getAttribute("name") === patch.macro,
      )
    );
    const count = macro?.getElementsByTagName("institution").length ?? 0;
    const expected =
      patch.operation === "intro-branches" ? 2 * patch.expect : patch.expect;
    if (count !== expected) {
      fail(
        styleFile,
        `macro "${patch.macro}" has ${count} <institution> elements after ` +
          `patching, expected ${expected}`,
      );
    }
  }
}

/**
 * The manifest the plugin reads to find variants.
 *
 * @param {StyleSpec[]} specs
 */
export function manifest(specs) {
  /** @type {Record<string, object>} */
  const variants = {};
  for (const spec of specs) {
    variants[spec.id] = {
      file: spec.file,
      usesIntroducer: spec.usesIntroducer,
      ...(spec.introducerScope
        ? { introducerScope: spec.introducerScope }
        : {}),
      ...(spec.bibliographyForm
        ? { bibliographyForm: spec.bibliographyForm }
        : {}),
      ...(spec.webpageKeyVariable
        ? { webpageKeyVariable: spec.webpageKeyVariable }
        : {}),
    };
  }
  return JSON.stringify({ introVariable: INTRO_VARIABLE, variants }, null, 2);
}
