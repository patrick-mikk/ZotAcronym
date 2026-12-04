import { ENTIRE, SHORT } from "./institution.mjs";

/**
 * Chicago 18 author-date: "(WHO 2020)" in every citation, and a reference
 * list entry "WHO (World Health Organization). 2020." filed under the
 * acronym.
 *
 * @type {import("../lib/patch.mjs").StyleSpec}
 */
export default {
  id: "http://www.zotero.org/styles/chicago-author-date",
  upstream: "chicago-author-date.csl",
  file: "chicago-author-date.csl",
  usesIntroducer: false,
  // Supplied at runtime rather than written into the style: parentheses in
  // the style would also wrap organizations that have no acronym.
  bibliographyForm: "{short} ({long})",
  patches: [
    {
      operation: "insert-after",
      macro: "author-inline",
      select: {
        attributes: { and: "text", form: "short", initialize: "true" },
      },
      expect: 1,
      insert: SHORT,
    },
    {
      operation: "insert-after",
      macro: "author-bib",
      select: {
        attributes: {
          and: "text",
          "delimiter-precedes-last": "always",
          initialize: "false",
          "name-as-sort-order": "first",
        },
      },
      expect: 1,
      insert: ENTIRE,
    },
  ],
};
