import { SHORT, longThenShort } from "./institution.mjs";

/**
 * Shared parts of the Chicago 18 notes specs. The behaviour is a proposal
 * that still needs the user's confirmation (docs/PLUGIN_PLAN.md, section
 * 10), so it is kept in one place:
 *
 * - the first note that mentions an organization gives
 *   "World Health Organization (WHO)";
 * - every other note, full or shortened, gives "WHO";
 * - the bibliography keeps the full name (no patch to `author-bib`).
 *
 * To print the acronym in every note instead, drop the intro branches and
 * insert `NOTE_LATER` after the names, as Chicago author-date does.
 */

/**
 * A note prints each work separately, so only the first work by the
 * organization in the introducing note gets the long form.
 */
export const NOTE_INTRODUCER_SCOPE = "first-item";

/** Organization in the note that introduces it. */
export const NOTE_INTRO = longThenShort("(", ")");

/** Organization in every other note. */
export const NOTE_LATER = SHORT;

/** The `<name>` of the full-note macro `author-note`. */
export const AUTHOR_NOTE_NAME = {
  attributes: { and: "text", initialize: "false" },
};

/** The `<name>` of the shortened-note macro `author-short`. */
export const AUTHOR_SHORT_NAME = {
  attributes: { and: "text", form: "short", initialize: "true" },
};
