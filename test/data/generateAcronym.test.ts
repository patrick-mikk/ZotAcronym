import { assert } from "chai";
import { generateAcronym } from "../../src/data/generateAcronym";
import { suggestAcronym } from "../../src/data/suggestAcronym";

/** Pure suggestion functions, imported directly. */

describe("acronym suggestions", function () {
  describe("generateAcronym", function () {
    const cases: [string, string | undefined][] = [
      ["World Health Organization", "WHO"],
      ["United Nations Children's Fund", "UNCF"],
      ["United Nations Children’s Fund", "UNCF"],
      ["Centers for Disease Control and Prevention", "CDCP"],
      // A hyphenated word counts once.
      ["Organisation for Economic Co-operation and Development", "OECD"],
      ["Bank of England", "BE"],
      ["Ministère de la Santé", "MS"],
      ["World Bank", "WB"],
      ["International Monetary Fund", "IMF"],
      ["The World Bank", "WB"],
      ["Food and Agriculture Organization of the United Nations", "FAOUN"],
      ["Office for National Statistics", "ONS"],
      ["Department of Health & Social Care", "DHSC"],
      ["Bundesministerium für Bildung und Forschung", "BBF"],
      ["Instituto Nacional de Estadística y Geografía", "INEG"],
      ["Agence de l'Environnement et de la Maîtrise de l'Énergie", "AEMÉ"],
      ["Robert Koch-Institut", "RK"],
      // Words in capitals are kept whole.
      ["NATO Parliamentary Assembly", "NATOPA"],
      ["U.S. Department of Agriculture", "USDA"],
      ["US Geological Survey", "USGS"],
      // A name in capitals is not an acronym.
      ["WORLD HEALTH ORGANIZATION", "WHO"],
      // Digits are left out.
      ["Agenda 2030 Working Group", "AWG"],
      ["Group of 77", undefined],
      // Case of joining words does not matter.
      ["Bank OF England", "BE"],
      ["  World   Health\tOrganization  ", "WHO"],
      ["world health organization", "WHO"],
      ["Médecins Sans Frontières", "MSF"],
      ["Amnesty International – UK Section", "AIUKS"],
      // Too short, or the name is already an acronym.
      ["Reuters", undefined],
      ["The Lancet", undefined],
      ["UNICEF", undefined],
      ["", undefined],
      ["   ", undefined],
      ["of the and", undefined],
      ["& Co.", undefined],
    ];

    it("follows the documented rules", function () {
      for (const [name, expected] of cases) {
        assert.strictEqual(
          generateAcronym(name),
          expected,
          JSON.stringify(name),
        );
      }
    });

    it("handles null and undefined", function () {
      assert.isUndefined(generateAcronym(null));
      assert.isUndefined(generateAcronym(undefined));
    });

    it("never gives a value an acronym line cannot hold", function () {
      for (const name of [
        "A = B Corporation",
        "Line\nBreak Institute",
        "Equals=Sign Society",
        "Tab\tSeparated Agency",
      ]) {
        const acronym = generateAcronym(name);
        assert.isOk(acronym, name);
        assert.notMatch(acronym!, /[=\r\n\s]/, name);
      }
    });
  });

  describe("suggestAcronym", function () {
    const WHO = "World Health Organization";
    const library = (acronym?: string) => (_id: number, _name: string) =>
      acronym;

    it("prefers the library's acronym", async function () {
      assert.deepEqual(
        await suggestAcronym(1, WHO, {
          getLibraryAcronym: library("W.H.O."),
          lookupKnownAcronym: () => "WHO",
        }),
        { acronym: "W.H.O.", source: "library" },
      );
    });

    it("uses a built-in acronym next, also from an async lookup", async function () {
      const UNICEF = "United Nations Children's Fund";
      assert.deepEqual(
        await suggestAcronym(1, UNICEF, {
          getLibraryAcronym: library(),
          lookupKnownAcronym: async (name) =>
            name === UNICEF ? "UNICEF" : undefined,
        }),
        { acronym: "UNICEF", source: "known" },
      );
      assert.deepEqual(
        await suggestAcronym(1, UNICEF, {
          getLibraryAcronym: library(),
          lookupKnownAcronym: () => "UNICEF",
        }),
        { acronym: "UNICEF", source: "known" },
      );
    });

    it("falls back to initials", async function () {
      const passed: [number, string][] = [];
      assert.deepEqual(
        await suggestAcronym(7, ` ${WHO} `, {
          getLibraryAcronym: (id, name) => {
            passed.push([id, name]);
            return undefined;
          },
          lookupKnownAcronym: async () => undefined,
        }),
        { acronym: "WHO", source: "generated" },
      );
      assert.deepEqual(passed, [[7, WHO]]);
      assert.deepEqual(
        await suggestAcronym(1, WHO, { getLibraryAcronym: library() }),
        { acronym: "WHO", source: "generated" },
      );
    });

    it("skips a lookup that fails or gives an unusable value", async function () {
      const logError = Zotero.logError;
      Zotero.logError = () => {};
      try {
        assert.deepEqual(
          await suggestAcronym(1, WHO, {
            getLibraryAcronym: library(),
            lookupKnownAcronym: async () => {
              throw new Error("broken");
            },
          }),
          { acronym: "WHO", source: "generated" },
        );
      } finally {
        Zotero.logError = logError;
      }
      assert.deepEqual(
        await suggestAcronym(1, WHO, {
          getLibraryAcronym: library("A=B"),
          lookupKnownAcronym: () => " ",
        }),
        { acronym: "WHO", source: "generated" },
      );
    });

    it("gives nothing for a one-word name", async function () {
      assert.isUndefined(
        await suggestAcronym(1, "Reuters", { getLibraryAcronym: library() }),
      );
      assert.isUndefined(
        await suggestAcronym(1, "  ", { getLibraryAcronym: library("X") }),
      );
    });
  });
});
