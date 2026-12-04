/**
 * `<institution>` elements shared by the specs. See docs/ADDING_A_STYLE.md
 * for what each option does.
 */

/** Acronym only, for organizations that have one. */
export const SHORT = '<institution institution-parts="short"/>';

/**
 * Full name followed by the acronym, for example
 * "World Health Organization [WHO]".
 *
 * @param {string} open Text before the acronym.
 * @param {string} close Text after the acronym.
 */
export const longThenShort = (open, close) =>
  `<institution institution-parts="long-short">` +
  `<institution-part name="short" prefix="${open}" suffix="${close}"/>` +
  `</institution>`;

/**
 * The whole organization name comes from the plugin's `institution-entire`
 * lookup, filled from the spec's `bibliographyForm`. Organizations without
 * an acronym keep their name unchanged.
 */
export const ENTIRE = '<institution form="short"/>';
