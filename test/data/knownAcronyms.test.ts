import { assert } from "chai";
import { config } from "../../package.json";
import type { DataApi } from "../../src/data";
import {
  applyOverrides,
  buildIndex,
  entriesFromFile,
  isAcronymLike,
  normalizeName,
  pickNames,
  pickShortName,
} from "../../src/data/knownAcronymsCore";

/**
 * The built-in table of known acronyms. The lookup is tested through the
 * running plugin, because this test bundle has its own copy of any module
 * it imports. The pure helpers use no Zotero globals and are imported
 * directly.
 */

const FILE_URL = `chrome://${config.addonRef}/content/data/known-acronyms.json`;

function dataApi(): DataApi {
  const data = (Zotero as any)[config.addonInstance].api.data as DataApi;
  assert.isOk(data, "data layer is running");
  return data;
}

describe("known acronyms", function () {
  this.timeout(30000);

  describe("normalizeName", function () {
    it("ignores case, accents and punctuation", function () {
      assert.equal(
        normalizeName("Médecins  Sans-Frontières!"),
        "medecins sans frontieres",
      );
      assert.equal(
        normalizeName("WORLD Health organization"),
        "world health organization",
      );
    });

    it("reads & as and, joins apostrophes and drops a leading The", function () {
      assert.equal(
        normalizeName("The United Nations Children’s Fund"),
        "united nations childrens fund",
      );
      assert.equal(normalizeName("Food & Agriculture"), "food and agriculture");
      assert.equal(normalizeName("Theodore Trust"), "theodore trust");
    });

    it("does not merge spelling variants", function () {
      assert.notEqual(
        normalizeName("World Health Organisation"),
        normalizeName("World Health Organization"),
      );
    });
  });

  describe("isAcronymLike", function () {
    it("accepts acronyms and initialisms", function () {
      for (const short of ["WHO", "UNICEF", "OECD", "AT&T", "G20", "DfID"]) {
        assert.isTrue(isAcronymLike(short), short);
      }
    });

    it("rejects shortened words and other forms", function () {
      for (const short of [
        "Reuters",
        "Unicef",
        "Ofcom",
        "W",
        "WHO-",
        "NHS England",
        "U.N.",
        "ABCDEFGHIJK",
      ]) {
        assert.isFalse(isAcronymLike(short), short);
      }
    });
  });

  describe("pickShortName", function () {
    it("prefers capitals only, then the shortest", function () {
      assert.equal(pickShortName(["UNCF", "UNICEF"], "x"), "UNCF");
      assert.equal(pickShortName(["DfID", "DFID"], "x"), "DFID");
      assert.equal(pickShortName(["G-20", "GTW"], "x"), "GTW");
    });

    it("skips short names that are not acronyms or equal the label", function () {
      assert.isUndefined(pickShortName(["Reuters"], "Reuters"));
      assert.equal(pickShortName(["Reuters", "TR"], "Thomson Reuters"), "TR");
    });

    it("keeps an acronym used as the label", function () {
      assert.equal(pickShortName(["UNESCO"], "UNESCO"), "UNESCO");
    });
  });

  describe("pickNames", function () {
    it("keeps full names and leaves out short forms and addresses", function () {
      assert.deepEqual(
        pickNames(
          "World Health Organization",
          [
            "WHO",
            "who.int",
            "World Health Organization (WHO)",
            "World Health Organisation",
            "world health organization",
          ],
          "WHO",
        ),
        ["World Health Organization", "World Health Organisation"],
      );
    });

    it("takes the full names from aliases when the label is the acronym", function () {
      assert.deepEqual(
        pickNames("UNICEF", ["United Nations Children's Fund"], "UNICEF"),
        ["United Nations Children's Fund"],
      );
    });
  });

  describe("applyOverrides and buildIndex", function () {
    const wikidata = [
      { id: "Q1", acronym: "RWB", names: ["Reporters Without Borders"] },
      { id: "Q2", acronym: "WB", names: ["World Bank"] },
      { id: "Q3", acronym: "AAA", names: ["Alpha Agency", "Shared Name"] },
      { id: "Q4", acronym: "BBB", names: ["Beta Board", "Shared Name"] },
      { id: "Q5", acronym: "CCC", names: ["Gamma Council", "Old Name"] },
    ];

    it("lets overrides replace, add and remove entries", function () {
      const merged = applyOverrides(wikidata, {
        entries: [
          { id: "Q1", acronym: "RSF", names: ["Reporters sans frontières"] },
          { acronym: "DDD", names: ["Delta Department", "Gamma Council"] },
        ],
        remove: ["Q2"],
        removeNames: ["Old Name"],
      });
      const { map } = buildIndex(merged);
      assert.equal(map.get(normalizeName("Reporters Without Borders")), "RSF");
      assert.equal(map.get(normalizeName("Reporters sans frontieres")), "RSF");
      assert.equal(map.get(normalizeName("Delta Department")), "DDD");
      assert.equal(map.get(normalizeName("Gamma Council")), "DDD");
      assert.isFalse(map.has(normalizeName("World Bank")));
      assert.isFalse(map.has(normalizeName("Old Name")));
    });

    it("drops names two organizations give different acronyms", function () {
      const { map, ambiguous } = buildIndex(wikidata);
      assert.isFalse(map.has("shared name"));
      assert.deepEqual([...ambiguous], ["shared name"]);
      assert.equal(map.get("alpha agency"), "AAA");
    });

    it("keeps a shared name when the acronym is the same", function () {
      const { map, ambiguous } = buildIndex([
        { acronym: "EPA", names: ["Environmental Protection Agency"] },
        { acronym: "EPA", names: ["The Environmental Protection Agency"] },
      ]);
      assert.equal(map.get("environmental protection agency"), "EPA");
      assert.equal(ambiguous.size, 0);
    });
  });

  describe("data file", function () {
    let text: string;
    let parsed: any;

    before(async function () {
      text = await Zotero.File.getContentsFromURLAsync(FILE_URL);
      parsed = JSON.parse(text);
    });

    it("has a header and well-formed entries", function () {
      const header = parsed.header;
      assert.match(header.source, /Wikidata/);
      assert.equal(header.license, "CC0-1.0");
      assert.match(header.endpoint, /^https:\/\/\S+\/sparql$/);
      assert.match(header.queried, /^\d{4}-\d{2}-\d{2}$/);
      assert.equal(header.entries, parsed.entries.length);
      const entries = entriesFromFile(parsed);
      assert.equal(
        header.names,
        entries.reduce((sum, entry) => sum + entry.names.length, 0),
      );
      for (const entry of entries) {
        assert.isTrue(isAcronymLike(entry.acronym), entry.acronym);
        assert.isAbove(entry.names.length, 0);
      }
    });

    it("is a sensible size", function () {
      assert.isAtLeast(parsed.entries.length, 2000);
      assert.isAtMost(parsed.entries.length, 8000);
      assert.isBelow(text.length, 600 * 1024);
    });

    it("has no ambiguous names left", function () {
      assert.equal(buildIndex(entriesFromFile(parsed)).ambiguous.size, 0);
    });
  });

  describe("lookup through the plugin", function () {
    before(async function () {
      await dataApi().loadKnownAcronyms();
    });

    it("loads once", async function () {
      const data = dataApi();
      assert.strictEqual(data.loadKnownAcronyms(), data.loadKnownAcronyms());
      assert.equal(data.knownAcronymsInfo()?.license, "CC0-1.0");
    });

    it("knows commonly cited organizations", function () {
      const lookup = dataApi().lookupKnownAcronym;
      const expected: Record<string, string> = {
        "World Health Organization": "WHO",
        "United Nations Children's Fund": "UNICEF",
        "United Nations Educational, Scientific and Cultural Organization":
          "UNESCO",
        "Centers for Disease Control and Prevention": "CDC",
        "Organisation for Economic Co-operation and Development": "OECD",
        "National Institutes of Health": "NIH",
        "National Institute of Mental Health": "NIMH",
        "American Psychological Association": "APA",
        "International Monetary Fund": "IMF",
        "Food and Agriculture Organization of the United Nations": "FAO",
        "International Labour Organization": "ILO",
        "United Nations Development Programme": "UNDP",
        "Office of the United Nations High Commissioner for Refugees": "UNHCR",
        "Intergovernmental Panel on Climate Change": "IPCC",
        "European Central Bank": "ECB",
        "International Organization for Standardization": "ISO",
        "Office for National Statistics": "ONS",
        "Australian Bureau of Statistics": "ABS",
        "National Aeronautics and Space Administration": "NASA",
        "North Atlantic Treaty Organization": "NATO",
      };
      for (const [name, acronym] of Object.entries(expected)) {
        assert.equal(lookup(name), acronym, name);
      }
    });

    it("matches regardless of case, &, accents and a leading The", function () {
      const lookup = dataApi().lookupKnownAcronym;
      assert.equal(lookup("world health organization"), "WHO");
      assert.equal(lookup("The World Health Organization"), "WHO");
      assert.equal(lookup("WORLD HEALTH ORGANISATION"), "WHO");
      assert.equal(lookup("United Nations Children’s Fund"), "UNICEF");
      assert.equal(lookup("Food & Agriculture Organization"), "FAO");
      assert.equal(lookup("Medecins Sans Frontieres"), "MSF");
      assert.equal(lookup("  Médecins sans frontières. "), "MSF");
    });

    it("answers undefined for unknown names", function () {
      const lookup = dataApi().lookupKnownAcronym;
      assert.isUndefined(lookup("Zzyzx Society for Imaginary Research"));
      assert.isUndefined(lookup(""));
      assert.isUndefined(lookup("WHO"));
    });

    it("lets the overrides win", function () {
      const lookup = dataApi().lookupKnownAcronym;
      // Wikidata gives RWB; the overrides give the usual RSF.
      assert.equal(lookup("Reporters Without Borders"), "RSF");
      // Removed: Wikidata's WB is not a usual abbreviation.
      assert.isUndefined(lookup("World Bank"));
      // Added: not in the Wikidata results at all.
      assert.equal(
        lookup("Substance Abuse and Mental Health Services Administration"),
        "SAMHSA",
      );
    });

    it("feeds the item pane suggestions, after the library", async function () {
      const data = dataApi();
      const libraryID = Zotero.Libraries.userLibraryID;
      // An organization unlikely to be in the test library.
      const unicef = await data.suggestAcronym(
        libraryID,
        "United Nations Children's Fund",
      );
      assert.deepEqual(unicef, { acronym: "UNICEF", source: "known" });
      // Names the table does not know still get initials.
      const made = await data.suggestAcronym(
        libraryID,
        "Fictional Board of Example Studies",
      );
      assert.deepEqual(made, { acronym: "FBES", source: "generated" });
    });
  });
});
