import { assert } from "chai";
import { findIntroducers, parseAcronyms } from "./acronyms";
import { IntegrationHarness } from "./dummyDocument";
import { DOC_PREF, installSessionAdapter } from "./sessionAdapter";

/**
 * Phase 0 feasibility test. See docs/PHASE0_RESULTS.md.
 *
 * These tests run inside Zotero. They drive Zotero's real integration code,
 * the code shared by Word, LibreOffice and Google Docs, against an in-memory
 * document, with a prototype of the plugin's engine adapter installed.
 */

const Z = Zotero as any;

const APA = "http://www.zotero.org/styles/apa";
const CHICAGO_AUTHOR_DATE = "http://www.zotero.org/styles/chicago-author-date";
const CHICAGO_NOTES = "http://www.zotero.org/styles/chicago-notes-bibliography";

const WHO = "World Health Organization";
const CDC = "Centers for Disease Control and Prevention";
const WHO_LINE = `Author Acronym: ${WHO} = WHO`;
const CDC_LINE = `Author Acronym: ${CDC} = CDC`;

const ON = { [DOC_PREF]: "on" };

const organization = (name: string) => ({ name, creatorType: "author" });
const person = (firstName: string, lastName: string) => ({
  firstName,
  lastName,
  creatorType: "author",
});

async function createItem(
  type: string,
  title: string,
  creators: object[],
  year: string,
  extra = "",
) {
  const item = new Zotero.Item(type as any);
  item.setField("title", title);
  item.setField("date", year);
  item.setCreators(creators as any);
  if (extra) {
    item.setField("extra", extra);
  }
  await item.saveTx();
  return item;
}

describe("Phase 0 feasibility", function () {
  this.timeout(120000);

  const harness = new IntegrationHarness();
  let uninstallAdapter: () => void;
  let who2020: Zotero.Item;
  let who2021a: Zotero.Item;
  let who2021b: Zotero.Item;
  let joint: Zotero.Item;
  let mixed: Zotero.Item;
  let doe: Zotero.Item;
  let worldBank: Zotero.Item;

  before(async function () {
    await Zotero.Schema.schemaUpdatePromise;
    await Zotero.Styles.init();
    who2020 = await createItem(
      "report",
      "Global report on health",
      [organization(WHO)],
      "2020",
      WHO_LINE,
    );
    who2021a = await createItem(
      "report",
      "Second report on health",
      [organization(WHO)],
      "2021",
      WHO_LINE,
    );
    who2021b = await createItem(
      "report",
      "Third report on health",
      [organization(WHO)],
      "2021",
      WHO_LINE,
    );
    joint = await createItem(
      "report",
      "Joint report",
      [organization(CDC), organization(WHO)],
      "2018",
      `${WHO_LINE}\n${CDC_LINE}`,
    );
    mixed = await createItem(
      "book",
      "Mixed book",
      [person("Jane", "Smith"), organization(WHO)],
      "2019",
      WHO_LINE,
    );
    doe = await createItem("book", "A book", [person("John", "Doe")], "2017");
    worldBank = await createItem(
      "report",
      "Development report",
      [organization("World Bank")],
      "2014",
    );
    harness.install();
    uninstallAdapter = installSessionAdapter();
  });

  after(function () {
    uninstallAdapter?.();
    harness.uninstall();
  });

  describe("acronym data", function () {
    it("reads acronym lines from the Extra field", function () {
      const acronyms = parseAcronyms(`${WHO_LINE}\nDOI: 10.1/x\n${CDC_LINE}`);
      assert.equal(acronyms.get(WHO), "WHO");
      assert.equal(acronyms.get(CDC), "CDC");
      assert.equal(acronyms.size, 2);
    });

    it("reaches the citation data Zotero builds for an item", function () {
      const cslItem = Z.Utilities.Item.itemToCSLJSON(who2020);
      assert.equal(cslItem.note, WHO_LINE);
      assert.deepEqual(cslItem.author, [{ literal: WHO }]);
    });

    it("treats every work in the introducing citation as an introducer", function () {
      const organizations: Record<string, string[]> = {
        a: [WHO],
        b: [WHO],
        c: [WHO],
        d: [],
      };
      const introducers = findIntroducers(
        [["d"], ["a", "b"], ["c"], ["a"]],
        (id) => organizations[id],
      );
      assert.sameMembers([...introducers], ["a", "b"]);
    });
  });

  describe("document setting", function () {
    function documentData(dataVersion?: number) {
      const data = new Z.Integration.DocumentData();
      data.style = { styleID: APA, locale: "en-US", hasBibliography: true };
      data.prefs = { fieldType: "Field", noteType: 0, ...ON };
      data.sessionID = "session";
      if (dataVersion) {
        data.dataVersion = dataVersion;
      }
      return data;
    }

    it("survives the XML document format", function () {
      const saved = documentData().serialize();
      assert.include(saved, "<data ");
      assert.equal(new Z.Integration.DocumentData(saved).prefs[DOC_PREF], "on");
    });

    it("survives the JSON document format", function () {
      const saved = documentData(4).serialize();
      assert.equal(JSON.parse(saved).dataVersion, 4);
      assert.equal(new Z.Integration.DocumentData(saved).prefs[DOC_PREF], "on");
    });
  });

  describe("APA 7", function () {
    it("spells the organization out once, then uses the acronym", async function () {
      const doc = this.test!.fullTitle();
      await harness.createDocument(doc, APA, ON);
      await harness.cite(doc, [who2020]);
      await harness.cite(doc, [who2020]);
      await harness.cite(doc, [who2021a]);
      assert.deepEqual(harness.texts(doc), [
        "(World Health Organization [WHO], 2020)",
        "(WHO, 2020)",
        "(WHO, 2021)",
      ]);
    });

    it("moves the introduction when a citation is inserted earlier", async function () {
      const doc = this.test!.fullTitle();
      await harness.createDocument(doc, APA, ON);
      await harness.cite(doc, [who2020]);
      await harness.cite(doc, [who2020]);
      await harness.cite(doc, [who2021a], 0);
      assert.deepEqual(harness.texts(doc), [
        "(World Health Organization [WHO], 2021)",
        "(WHO, 2020)",
        "(WHO, 2020)",
      ]);
    });

    it("keeps year suffixes for same-year works", async function () {
      const doc = this.test!.fullTitle();
      await harness.createDocument(doc, APA, ON);
      await harness.cite(doc, [who2021a]);
      await harness.cite(doc, [who2021b]);
      await harness.cite(doc, [who2021a]);
      assert.deepEqual(harness.texts(doc), [
        "(World Health Organization [WHO], 2021a)",
        "(WHO, 2021b)",
        "(WHO, 2021a)",
      ]);
    });

    it("groups several works by one organization in the introducing citation", async function () {
      const doc = this.test!.fullTitle();
      await harness.createDocument(doc, APA, ON);
      await harness.cite(doc, [who2021a, who2020, doe]);
      await harness.cite(doc, [who2020]);
      assert.deepEqual(harness.texts(doc), [
        "(Doe, 2017; World Health Organization [WHO], 2020, 2021)",
        "(WHO, 2020)",
      ]);
    });

    it("handles people, several organizations and organizations without an acronym", async function () {
      const doc = this.test!.fullTitle();
      await harness.createDocument(doc, APA, ON);
      await harness.cite(doc, [mixed]);
      await harness.cite(doc, [mixed]);
      await harness.cite(doc, [joint]);
      await harness.cite(doc, [joint]);
      await harness.cite(doc, [worldBank]);
      await harness.cite(doc, [doe]);
      assert.deepEqual(harness.texts(doc), [
        "(Smith & World Health Organization [WHO], 2019)",
        "(Smith & WHO, 2019)",
        // Known limit: WHO was introduced above, but an item is introduced
        // as a whole, so it is spelled out again beside CDC.
        "(Centers for Disease Control and Prevention [CDC] & World Health Organization [WHO], 2018)",
        "(CDC & WHO, 2018)",
        "(World Bank, 2014)",
        "(Doe, 2017)",
      ]);
    });

    it("keeps full names in the reference list", async function () {
      const doc = this.test!.fullTitle();
      await harness.createDocument(doc, APA, ON);
      await harness.cite(doc, [who2020]);
      await harness.cite(doc, [joint]);
      await harness.exec("addEditBibliography", doc);
      const bibliography = harness.texts(doc)[2];
      assert.include(bibliography, "World Health Organization. (2020).");
      // Zotero versions differ on a comma before the ampersand here.
      assert.match(
        bibliography,
        /Centers for Disease Control and Prevention,? & World Health Organization\. \(2018\)\./,
      );
      assert.notInclude(bibliography, "WHO");
      assert.notInclude(bibliography, "CDC");
    });

    it("formats for Google Docs as well as Word", async function () {
      const doc = this.test!.fullTitle();
      await harness.createDocument(doc, APA, ON, "html");
      await harness.cite(doc, [who2020]);
      await harness.cite(doc, [who2020]);
      assert.deepEqual(harness.texts(doc), [
        "(World Health Organization [WHO], 2020)",
        "(WHO, 2020)",
      ]);
    });

    it("stays stable across a refresh", async function () {
      const doc = this.test!.fullTitle();
      await harness.createDocument(doc, APA, ON);
      await harness.cite(doc, [who2020]);
      await harness.cite(doc, [who2021a]);
      const before = harness.texts(doc);
      await harness.exec("refresh", doc);
      assert.deepEqual(harness.texts(doc), before);
    });
  });

  describe("on and off", function () {
    const STANDARD = [
      "(World Health Organization, 2020)",
      "(World Health Organization, 2020)",
    ];
    const ACRONYMS = ["(World Health Organization [WHO], 2020)", "(WHO, 2020)"];

    it("leaves documents alone when the setting is off or missing", async function () {
      for (const [name, prefs] of [
        ["off", { [DOC_PREF]: "off" }],
        ["missing", {}],
      ] as const) {
        const doc = `${this.test!.fullTitle()} ${name}`;
        await harness.createDocument(doc, APA, prefs);
        await harness.cite(doc, [who2020]);
        await harness.cite(doc, [who2020]);
        assert.deepEqual(harness.texts(doc), STANDARD, name);
      }
    });

    it("leaves styles without a variant alone", async function () {
      const doc = this.test!.fullTitle();
      await harness.createDocument(
        doc,
        "http://www.zotero.org/styles/harvard-cite-them-right",
        ON,
      );
      await harness.cite(doc, [who2020]);
      assert.include(harness.texts(doc)[0], "World Health Organization");
      assert.notInclude(harness.texts(doc)[0], "WHO");
    });

    it("switches through Document Preferences and saves the choice in the document", async function () {
      const doc = this.test!.fullTitle();
      await harness.createDocument(doc, APA);
      await harness.cite(doc, [who2020]);
      await harness.cite(doc, [who2020]);
      harness.docPrefs = {
        style: APA,
        locale: "en-US",
        fieldType: "Field",
        automaticJournalAbbreviations: false,
        useEndnotes: 0,
      };

      harness.docPrefs[DOC_PREF] = "on";
      await harness.exec("setDocPrefs", doc);
      assert.deepEqual(harness.texts(doc), ACRONYMS);
      assert.include(harness.applications[doc].doc.data, 'value="on"');

      harness.docPrefs[DOC_PREF] = "off";
      await harness.exec("setDocPrefs", doc);
      assert.deepEqual(harness.texts(doc), STANDARD);
      assert.include(harness.applications[doc].doc.data, 'value="off"');
    });

    it("degrades to full names without the plugin and recovers with it", async function () {
      const doc = this.test!.fullTitle();
      await harness.createDocument(doc, APA, ON);
      await harness.cite(doc, [who2020]);
      await harness.cite(doc, [who2020]);
      assert.deepEqual(harness.texts(doc), ACRONYMS);

      uninstallAdapter();
      try {
        harness.forgetSession(doc);
        await harness.exec("refresh", doc);
        assert.deepEqual(harness.texts(doc), STANDARD);
        assert.include(harness.applications[doc].doc.data, 'value="on"');
      } finally {
        uninstallAdapter = installSessionAdapter();
      }

      harness.forgetSession(doc);
      await harness.exec("refresh", doc);
      assert.deepEqual(harness.texts(doc), ACRONYMS);
    });
  });

  describe("document contents", function () {
    it("stores the acronym with the citation and nothing internal", async function () {
      const doc = this.test!.fullTitle();
      await harness.createDocument(doc, APA, ON);
      await harness.cite(doc, [who2020]);
      const code = harness.applications[doc].doc.fields[0].code;
      assert.include(code, WHO_LINE);
      assert.notInclude(code, "zotacronym");
    });

    it("works for cited items that are missing from the library", async function () {
      const doc = this.test!.fullTitle();
      const temporary = await createItem(
        "report",
        "Soon deleted",
        [organization(WHO)],
        "2016",
        WHO_LINE,
      );
      await harness.createDocument(doc, APA, ON);
      await harness.cite(doc, [temporary]);
      await harness.cite(doc, [temporary]);
      await temporary.eraseTx();
      harness.forgetSession(doc);
      await harness.exec("refresh", doc);
      assert.deepEqual(harness.texts(doc), [
        "(World Health Organization [WHO], 2016)",
        "(WHO, 2016)",
      ]);
    });
  });

  describe("Chicago 18 author-date", function () {
    it("uses the acronym in citations and leads the reference with it", async function () {
      const doc = this.test!.fullTitle();
      await harness.createDocument(doc, CHICAGO_AUTHOR_DATE, ON);
      await harness.cite(doc, [who2020]);
      await harness.cite(doc, [joint]);
      await harness.cite(doc, [worldBank]);
      await harness.cite(doc, [doe]);
      await harness.exec("addEditBibliography", doc);
      const texts = harness.texts(doc);
      assert.deepEqual(texts.slice(0, 4), [
        "(WHO 2020)",
        "(CDC and WHO 2018)",
        "(World Bank 2014)",
        "(Doe 2017)",
      ]);
      const entries = texts[4].split("\n").map((line) => line.trim());
      const position = (start: string) =>
        entries.findIndex((entry) => entry.includes(start));
      const order = [
        "CDC (Centers for Disease Control and Prevention) and WHO (World Health Organization). 2018.",
        "Doe, John. 2017.",
        "WHO (World Health Organization). 2020.",
        "World Bank. 2014.",
      ].map(position);
      assert.notInclude(order, -1, texts[4]);
      assert.deepEqual(
        order,
        [...order].sort((a, b) => a - b),
        "entries are filed under the acronym",
      );
    });
  });

  describe("Chicago 18 notes", function () {
    it("introduces the acronym in the first note and uses it afterwards", async function () {
      const doc = this.test!.fullTitle();
      await harness.createDocument(doc, CHICAGO_NOTES, ON);
      await harness.cite(doc, [who2020]);
      await harness.cite(doc, [who2021a]);
      await harness.cite(doc, [who2020]);
      await harness.cite(doc, [worldBank]);
      await harness.exec("addEditBibliography", doc);
      const texts = harness.texts(doc);
      assert.include(texts[0], "World Health Organization (WHO), ");
      assert.include(texts[1], "{\\rtf WHO, ");
      assert.include(texts[2], "{\\rtf WHO, ");
      assert.include(texts[3], "World Bank, ");
      assert.include(texts[4], "World Health Organization. ");
      assert.notInclude(texts[4], "WHO");
    });
  });
});
