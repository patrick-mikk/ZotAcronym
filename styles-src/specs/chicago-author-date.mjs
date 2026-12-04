import { ENTIRE, SHORT } from "./institution.mjs";

/**
 * Chicago 18 author-date: "(WHO 2020)" in every citation, and a reference
 * list entry "WHO (World Health Organization). 2020." filed under the
 * acronym.
 *
 * Upstream also prints "(Container Title)" after the author of a webpage
 * that has a short container title and no publisher, as a key to an author
 * given as an abbreviation (CMOS18 13.127), and then leaves the container
 * title out of the source. Zotero has no webpage field for a short
 * container title, so this only happens when the user sets one in Extra.
 * With an acronym the plugin already gives the key, which would read "WHO
 * (World Health Organization) (World Health Organization)". The style
 * cannot tell whether the plugin knows an acronym, so instead the engine
 * leaves `container-title-short` out of its private copy of such a webpage
 * (`webpageKeyVariable`). The entry then reads like any other webpage:
 * "WHO (World Health Organization). 2023. “Title.” Site Name. URL."
 * Organizations without an acronym keep upstream's key.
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
  webpageKeyVariable: "container-title-short",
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
