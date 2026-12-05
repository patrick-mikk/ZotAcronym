import chicagoAuthorDate from "./chicago-author-date.mjs";

/**
 * Surveillance & Society: Chicago 18 author-date with a colon before page
 * numbers, "(WHO 2020: 200)". Apart from that colon and its <info> block,
 * the style is identical to the official Chicago author-date, so it takes
 * the same patches and gives the same acronym output: the acronym in every
 * citation and "WHO (World Health Organization). 2020." in the reference
 * list.
 *
 * The style is not in the official CSL repository yet. Its pinned copy
 * records its own `source` in SOURCE.json, and `npm run styles:update`
 * leaves it alone.
 *
 * @type {import("../lib/patch.mjs").StyleSpec}
 */
export default {
  ...chicagoAuthorDate,
  id: "http://www.zotero.org/styles/surveillance-and-society-colon",
  upstream: "surveillance-and-society-colon.csl",
  file: "surveillance-and-society-colon.csl",
};
