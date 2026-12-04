import { SHORT, longThenShort } from "./institution.mjs";

/**
 * APA 7: "(World Health Organization [WHO], 2020)" in the citation that
 * introduces the acronym, "(WHO, 2020)" afterwards. The reference list keeps
 * the full name, so only the in-text macro changes.
 *
 * @type {import("../lib/patch.mjs").StyleSpec}
 */
export default {
  id: "http://www.zotero.org/styles/apa",
  upstream: "apa.csl",
  file: "apa.csl",
  usesIntroducer: true,
  patches: [
    {
      operation: "intro-branches",
      macro: "author-short",
      // The retrievable personal communication branch and the main branch.
      select: { attributes: { and: "symbol", form: "short" } },
      expect: 2,
      intro: longThenShort("[", "]"),
      later: SHORT,
    },
  ],
};
