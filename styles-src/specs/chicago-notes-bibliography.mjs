import {
  AUTHOR_NOTE_NAME,
  AUTHOR_SHORT_NAME,
  NOTE_INTRO,
  NOTE_INTRODUCER_SCOPE,
  NOTE_LATER,
} from "./chicago-notes.mjs";

/**
 * Chicago 18 notes and bibliography. The first note citing a work is a full
 * note (`author-note`); later notes, including ones that would be "ibid.",
 * are shortened (`author-short`). Only a full note can introduce an
 * organization, so the shortened macro always gets the acronym.
 *
 * @type {import("../lib/patch.mjs").StyleSpec}
 */
export default {
  id: "http://www.zotero.org/styles/chicago-notes-bibliography",
  upstream: "chicago-notes-bibliography.csl",
  file: "chicago-notes-bibliography.csl",
  usesIntroducer: true,
  introducerScope: NOTE_INTRODUCER_SCOPE,
  patches: [
    {
      operation: "intro-branches",
      macro: "author-note",
      select: AUTHOR_NOTE_NAME,
      expect: 1,
      intro: NOTE_INTRO,
      later: NOTE_LATER,
    },
    {
      operation: "insert-after",
      macro: "author-short",
      select: AUTHOR_SHORT_NAME,
      expect: 1,
      insert: NOTE_LATER,
    },
  ],
};
