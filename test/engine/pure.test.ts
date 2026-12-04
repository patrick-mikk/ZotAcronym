import { assert } from "chai";
import {
  answerFor,
  fillBibliographyForm,
} from "../../src/engine/abbreviationProvider";
import {
  changedOrganizations,
  collectDocumentAcronyms,
  itemOrganizations,
  itemSignature,
} from "../../src/engine/documentAcronyms";
import { findIntroducers } from "../../src/engine/firstMention";

/**
 * Unit tests of the engine's pure logic. These modules use no Zotero
 * globals, so they are imported directly.
 */

const WHO = "World Health Organization";
const CDC = "Centers for Disease Control and Prevention";

describe("engine logic", function () {
  describe("findIntroducers", function () {
    const organizations: Record<string, string[]> = {
      who1: [WHO],
      who2: [WHO],
      who3: [WHO],
      cdc: [CDC],
      joint: [CDC, WHO],
      doe: [],
    };
    const of = (id: string) => organizations[id];

    it("flags only the first work in first-item scope", function () {
      const found = findIntroducers(
        [
          ["who1", "who2", "joint"],
          ["who3", "cdc"],
        ],
        of,
        "first-item",
      );
      // who1 introduces WHO, joint introduces CDC; nothing is left for later.
      assert.sameMembers([...found], ["who1", "joint"]);
    });

    it("returns nothing for an empty document", function () {
      assert.equal(findIntroducers([], of).size, 0);
    });

    it("picks the first citation that mentions an organization", function () {
      const introducers = findIntroducers([["doe"], ["who2"], ["who1"]], of);
      assert.sameMembers([...introducers], ["who2"]);
    });

    it("treats every work in the introducing citation as an introducer", function () {
      const introducers = findIntroducers(
        [["doe"], ["who1", "who2"], ["who3"], ["who1"]],
        of,
      );
      assert.sameMembers([...introducers], ["who1", "who2"]);
    });

    it("tracks organizations separately", function () {
      const introducers = findIntroducers(
        [["who1"], ["joint"], ["cdc"], ["who2"]],
        of,
      );
      // joint introduces CDC; WHO was introduced already.
      assert.sameMembers([...introducers], ["who1", "joint"]);
    });

    it("introduces several organizations from one item", function () {
      const introducers = findIntroducers([["joint"], ["who1"], ["cdc"]], of);
      assert.sameMembers([...introducers], ["joint"]);
    });

    it("ignores items without organizations", function () {
      assert.equal(findIntroducers([["doe"], ["doe"]], of).size, 0);
    });

    it("counts an item cited twice in the introducing citation once", function () {
      const introducers = findIntroducers([["who1", "who1"], ["who2"]], of);
      assert.sameMembers([...introducers], ["who1"]);
    });
  });

  describe("itemOrganizations", function () {
    it("uses author literals and skips people", function () {
      assert.deepEqual(
        itemOrganizations({
          author: [{ family: "Doe", given: "J" }, { literal: WHO }],
          editor: [{ literal: CDC }],
        }),
        [WHO],
      );
    });

    it("uses no other names when there are authors, even only people", function () {
      assert.deepEqual(
        itemOrganizations({
          author: [{ family: "Doe", given: "J" }],
          editor: [{ literal: CDC }],
        }),
        [],
      );
    });

    it("uses other name variables when there is no author", function () {
      assert.deepEqual(
        itemOrganizations({
          editor: [{ literal: WHO }],
          translator: [{ literal: CDC }, { family: "Doe" }],
        }),
        [WHO, CDC],
      );
    });

    it("trims names and drops duplicates", function () {
      assert.deepEqual(
        itemOrganizations({
          author: [{ literal: ` ${WHO} ` }, { literal: WHO }],
        }),
        [WHO],
      );
    });

    it("handles missing data", function () {
      assert.deepEqual(itemOrganizations(undefined), []);
      assert.deepEqual(itemOrganizations({}), []);
    });
  });

  describe("collectDocumentAcronyms", function () {
    it("takes the union over items in order, first line wins", function () {
      const acronyms = collectDocumentAcronyms([
        { note: `Author Acronym: ${WHO} = WHO` },
        undefined,
        { note: "DOI: 10.1/x" },
        { note: `Author Acronym: ${WHO} = OMS\nAuthor Acronym: ${CDC} = CDC` },
      ]);
      assert.deepEqual(
        [...acronyms],
        [
          [WHO, "WHO"],
          [CDC, "CDC"],
        ],
      );
    });

    it("ignores notes that are not text", function () {
      assert.equal(collectDocumentAcronyms([{ note: 5 }]).size, 0);
    });
  });

  describe("itemSignature", function () {
    const acronyms = new Map([[WHO, "WHO"]]);

    it("is empty for items the plugin does not affect", function () {
      assert.equal(itemSignature([], acronyms, false), "");
      assert.equal(itemSignature([CDC], acronyms, true), "");
    });

    it("changes with the introducer flag and the acronym", function () {
      const later = itemSignature([WHO], acronyms, false);
      const intro = itemSignature([WHO], acronyms, true);
      const other = itemSignature([WHO], new Map([[WHO, "OMS"]]), false);
      assert.notEqual(later, "");
      assert.notEqual(later, intro);
      assert.notEqual(later, other);
    });
  });

  describe("changedOrganizations", function () {
    it("finds added, removed and changed acronyms", function () {
      const changed = changedOrganizations(
        new Map([
          [WHO, "WHO"],
          [CDC, "CDC"],
          ["Same", "S"],
        ]),
        new Map([
          [WHO, "OMS"],
          ["New", "N"],
          ["Same", "S"],
        ]),
      );
      assert.sameMembers([...changed], [WHO, CDC, "New"]);
    });
  });

  describe("abbreviation answers", function () {
    const acronyms = new Map([[WHO, "WHO"]]);
    const FORM = "{short} ({long})";

    it("answers the short form with the acronym", function () {
      assert.equal(
        answerFor(acronyms, undefined, "institution-part", WHO),
        "WHO",
      );
    });

    it("answers the whole name only for styles with a bibliography form", function () {
      assert.isUndefined(
        answerFor(acronyms, undefined, "institution-entire", WHO),
      );
      assert.equal(
        answerFor(acronyms, FORM, "institution-entire", WHO),
        `WHO (${WHO})`,
      );
    });

    it("leaves other categories and unknown names alone", function () {
      assert.isUndefined(answerFor(acronyms, FORM, "container-title", WHO));
      assert.isUndefined(answerFor(acronyms, FORM, "institution-part", CDC));
    });

    it("fills placeholders literally", function () {
      assert.equal(
        fillBibliographyForm("{short} ({long}) {short}", "A $& B", "$1"),
        "$1 (A $& B) $1",
      );
    });
  });
});
