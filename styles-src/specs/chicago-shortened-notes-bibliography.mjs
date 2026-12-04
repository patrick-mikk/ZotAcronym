import {
  AUTHOR_SHORT_NAME,
  NOTE_INTRO,
  NOTE_INTRODUCER_SCOPE,
  NOTE_LATER,
} from "./chicago-notes.mjs";

/**
 * Chicago 18 shortened notes and bibliography. Every note, the first
 * included, is a shortened note printed by `author-short`, so that macro
 * carries the introduction.
 *
 * @type {import("../lib/patch.mjs").StyleSpec}
 */
export default {
  id: "http://www.zotero.org/styles/chicago-shortened-notes-bibliography",
  upstream: "chicago-shortened-notes-bibliography.csl",
  file: "chicago-shortened-notes-bibliography.csl",
  usesIntroducer: true,
  introducerScope: NOTE_INTRODUCER_SCOPE,
  patches: [
    {
      operation: "intro-branches",
      macro: "author-short",
      select: AUTHOR_SHORT_NAME,
      expect: 1,
      intro: NOTE_INTRO,
      later: NOTE_LATER,
    },
  ],
};
