/**
 * Prototype style patches for the Phase 0 feasibility test.
 *
 * Each function takes the XML of an official style, as installed in Zotero,
 * and returns a variant that renders organization acronyms. They use the
 * citeproc-js `institution` extension element, so the result is not valid
 * standard CSL.
 *
 * These are string patches on purpose. The real build will generate the
 * variants with a proper XML patch script. See docs/PLUGIN_PLAN.md.
 */

/** Item variable the plugin sets on items that introduce an acronym. */
export const INTRO_VARIABLE = "zotacronym-intro";

const SHORT = '<institution institution-parts="short"/>';
const longThenShort = (open: string, close: string) =>
  `<institution institution-parts="long-short"><institution-part name="short" prefix="${open}" suffix="${close}"/></institution>`;
/** Bibliography form supplied by the plugin through the `institution-entire` lookup. */
const ENTIRE = '<institution form="short"/>';

function macroBody(xml: string, name: string): [number, number] {
  const start = xml.indexOf(`<macro name="${name}">`);
  if (start === -1) {
    throw new Error(`Macro ${name} not found`);
  }
  const bodyStart = xml.indexOf(">", start) + 1;
  const end = xml.indexOf("</macro>", start);
  return [bodyStart, end];
}

function patchMacro(
  xml: string,
  name: string,
  patch: (body: string) => string,
): string {
  const [start, end] = macroBody(xml, name);
  const patched = patch(xml.slice(start, end));
  if (patched === xml.slice(start, end)) {
    throw new Error(`Patch for macro ${name} did not apply`);
  }
  return xml.slice(0, start) + patched + xml.slice(end);
}

function addAfterNames(body: string, nameElement: RegExp, addition: string) {
  return body.replace(nameElement, (match) => match + addition);
}

function introOrShort(body: string, nameElement: RegExp, intro: string) {
  return (
    `<choose><if variable="${INTRO_VARIABLE}" position="first" match="all">` +
    addAfterNames(body, nameElement, intro) +
    "</if><else>" +
    addAfterNames(body, nameElement, SHORT) +
    "</else></choose>"
  );
}

/** APA 7: "Full Name [ACR]" at the first mention, "ACR" afterwards. */
export function apaVariant(xml: string): string {
  return patchMacro(xml, "author-short", (body) =>
    introOrShort(
      body,
      /<name and="symbol" form="short"\/>/g,
      longThenShort("[", "]"),
    ),
  );
}

/**
 * Chicago 18 author-date: "ACR" in every citation, and a bibliography entry
 * that leads with the acronym.
 */
export function chicagoAuthorDateVariant(xml: string): string {
  xml = patchMacro(xml, "author-inline", (body) =>
    addAfterNames(
      body,
      /<name and="text" form="short" initialize="true"\/>/,
      SHORT,
    ),
  );
  return patchMacro(xml, "author-bib", (body) =>
    addAfterNames(
      body,
      /<name and="text" delimiter-precedes-last="always" initialize="false" name-as-sort-order="first"\/>/,
      ENTIRE,
    ),
  );
}

/**
 * Chicago 18 notes: "Full Name (ACR)" in the note that introduces the
 * acronym, "ACR" in other notes, full name in the bibliography.
 */
export function chicagoNotesVariant(xml: string): string {
  xml = patchMacro(xml, "author-note", (body) =>
    introOrShort(
      body,
      /<name and="text" initialize="false"\/>/,
      longThenShort("(", ")"),
    ),
  );
  return patchMacro(xml, "author-short", (body) =>
    addAfterNames(
      body,
      /<name and="text" form="short" initialize="true"\/>/g,
      SHORT,
    ),
  );
}

export const VARIANTS: Record<string, (xml: string) => string> = {
  "http://www.zotero.org/styles/apa": apaVariant,
  "http://www.zotero.org/styles/chicago-author-date": chicagoAuthorDateVariant,
  "http://www.zotero.org/styles/chicago-notes-bibliography":
    chicagoNotesVariant,
};

/**
 * How each style writes the bibliography form of an organization that has
 * an acronym. Styles missing here keep the full name.
 */
export const BIBLIOGRAPHY_FORMS: Record<
  string,
  (long: string, short: string) => string
> = {
  "http://www.zotero.org/styles/chicago-author-date": (long, short) =>
    `${short} (${long})`,
};
