import { assert } from "chai";
import { parseAcronyms, setAcronym } from "../../src/data/extraField";

/** Pure Extra field functions, imported directly. */

const WHO = "World Health Organization";
const WHO_LINE = `Author Acronym: ${WHO} = WHO`;

describe("extra field", function () {
  describe("parseAcronyms", function () {
    it("reads acronym lines and skips other lines", function () {
      const acronyms = parseAcronyms(
        `DOI: 10.1/x\n${WHO_LINE}\nnote text\nAuthor Acronym: World Bank = WB`,
      );
      assert.deepEqual(
        [...acronyms],
        [
          [WHO, "WHO"],
          ["World Bank", "WB"],
        ],
      );
    });

    it("returns an empty map for empty input", function () {
      assert.equal(parseAcronyms(null).size, 0);
      assert.equal(parseAcronyms(undefined).size, 0);
      assert.equal(parseAcronyms("").size, 0);
    });

    it("matches the label case-insensitively and tolerates whitespace", function () {
      const acronyms = parseAcronyms(
        [
          "author acronym: A = a",
          "  AUTHOR   ACRONYM  :   B   =   b  ",
          "\tAuthor Acronym:C=c",
        ].join("\n"),
      );
      assert.deepEqual(
        [...acronyms],
        [
          ["A", "a"],
          ["B", "b"],
          ["C", "c"],
        ],
      );
    });

    it("accepts Windows and old Mac line endings", function () {
      const acronyms = parseAcronyms(
        `${WHO_LINE}\r\nAuthor Acronym: X = Y\rAuthor Acronym: P = Q`,
      );
      assert.equal(acronyms.get(WHO), "WHO");
      assert.equal(acronyms.get("X"), "Y");
      assert.equal(acronyms.get("P"), "Q");
    });

    it("splits on the last '='", function () {
      const acronyms = parseAcronyms("Author Acronym: A = B Group = ABG");
      assert.equal(acronyms.get("A = B Group"), "ABG");
    });

    it("lets the first line win for a duplicated organization", function () {
      const acronyms = parseAcronyms(
        `${WHO_LINE}\nAuthor Acronym: ${WHO} = OMS`,
      );
      assert.equal(acronyms.get(WHO), "WHO");
      assert.equal(acronyms.size, 1);
    });

    it("ignores lines with an empty name, an empty acronym or no '='", function () {
      const acronyms = parseAcronyms(
        [
          "Author Acronym: = WHO",
          "Author Acronym: World Bank =",
          "Author Acronym: World Bank =   ",
          "Author Acronym: World Bank WB",
          "Author Acronym:",
          "Acronym: X = Y",
          "Author Acronyms: X = Y",
        ].join("\n"),
      );
      assert.equal(acronyms.size, 0);
    });

    it("compares names exactly after trimming", function () {
      const acronyms = parseAcronyms(
        "Author Acronym:   World Health Organization   = WHO",
      );
      assert.isTrue(acronyms.has(WHO));
      assert.isFalse(acronyms.has(WHO.toLowerCase()));
      assert.isFalse(acronyms.has("World  Health Organization"));
    });
  });

  describe("setAcronym", function () {
    it("adds a line to an empty field", function () {
      assert.equal(setAcronym("", WHO, "WHO"), WHO_LINE);
    });

    it("appends a line and keeps every other line", function () {
      const extra = "DOI: 10.1/x\nOriginal Date: 1999\nfree text";
      assert.equal(setAcronym(extra, WHO, "WHO"), `${extra}\n${WHO_LINE}`);
    });

    it("keeps a trailing line break", function () {
      assert.equal(setAcronym("A: b\n", WHO, "WHO"), `A: b\n${WHO_LINE}\n`);
    });

    it("replaces an existing line in place, in canonical form", function () {
      const extra = `A: 1\n  author acronym :  ${WHO}=OMS\nB: 2`;
      assert.equal(setAcronym(extra, WHO, "WHO"), `A: 1\n${WHO_LINE}\nB: 2`);
    });

    it("removes a line for null or an empty acronym", function () {
      assert.equal(
        setAcronym(`A: 1\n${WHO_LINE}\nB: 2`, WHO, null),
        "A: 1\nB: 2",
      );
      assert.equal(setAcronym(`A: 1\n${WHO_LINE}`, WHO, ""), "A: 1");
      assert.equal(setAcronym(`${WHO_LINE}\nB: 2`, WHO, "  "), "B: 2");
      assert.equal(setAcronym(WHO_LINE, WHO, null), "");
    });

    it("collapses duplicate lines into one", function () {
      const extra = `${WHO_LINE}\nA: 1\nAuthor Acronym: ${WHO} = OMS\nB: 2`;
      assert.equal(
        setAcronym(extra, WHO, "W"),
        `Author Acronym: ${WHO} = W\nA: 1\nB: 2`,
      );
      assert.equal(setAcronym(extra, WHO, null), "A: 1\nB: 2");
    });

    it("leaves other organizations alone", function () {
      const extra = `Author Acronym: World Bank = WB\n${WHO_LINE}`;
      assert.equal(setAcronym(extra, "World Bank", null), WHO_LINE);
      assert.equal(setAcronym(extra, "world bank", null), extra);
    });

    it("keeps Windows line endings", function () {
      const extra = `A: 1\r\n${WHO_LINE}\r\nB: 2`;
      assert.equal(
        setAcronym(extra, WHO, "OMS"),
        `A: 1\r\nAuthor Acronym: ${WHO} = OMS\r\nB: 2`,
      );
      assert.equal(setAcronym(extra, WHO, null), "A: 1\r\nB: 2");
      assert.equal(
        setAcronym("A: 1\r\nB: 2", WHO, "WHO"),
        `A: 1\r\nB: 2\r\n${WHO_LINE}`,
      );
    });

    it("returns the same text when nothing changes", function () {
      const extra = `A: 1\n${WHO_LINE}`;
      assert.equal(setAcronym(extra, WHO, "WHO"), extra);
      assert.equal(setAcronym(extra, ` ${WHO} `, " WHO "), extra);
      assert.equal(setAcronym("A: 1", WHO, null), "A: 1");
    });

    it("round-trips names containing '='", function () {
      const extra = setAcronym("", "A = B Group", "ABG");
      assert.equal(extra, "Author Acronym: A = B Group = ABG");
      assert.equal(parseAcronyms(extra).get("A = B Group"), "ABG");
      assert.equal(setAcronym(extra, "A = B Group", null), "");
    });

    it("rejects values that would not read back", function () {
      assert.throws(() => setAcronym("", "  ", "X"));
      assert.throws(() => setAcronym("", WHO, "A=B"));
      assert.throws(() => setAcronym("", "World\nHealth", "WHO"));
      assert.throws(() => setAcronym("", WHO, "W\r\nHO"));
    });
  });
});
