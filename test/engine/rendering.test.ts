import { assert } from "chai";
import { IntegrationHarness } from "../helpers/dummyDocument";
import {
  APA,
  CDC,
  CDC_LINE,
  CHICAGO_AUTHOR_DATE,
  ON,
  WHO,
  WHO_LINE,
  createItem,
  entries,
  organization,
  person,
  setExtra,
} from "../helpers/fixtures";

/**
 * Rendering with the acronym variants through Zotero's real integration
 * code (shared by Word, LibreOffice and Google Docs) and the adapter that
 * the running plugin installed at startup.
 */

describe("engine rendering", function () {
  this.timeout(120000);

  const harness = new IntegrationHarness();
  let who2020: Zotero.Item;
  let who2021a: Zotero.Item;
  let who2021b: Zotero.Item;
  let joint: Zotero.Item;
  let mixed: Zotero.Item;
  let doe: Zotero.Item;
  let worldBank: Zotero.Item;
  let whoNoLine: Zotero.Item;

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
    whoNoLine = await createItem(
      "report",
      "Report without a line",
      [organization(WHO)],
      "2012",
    );
    harness.install();
  });

  after(function () {
    harness.uninstall();
  });

  function doc(test: Mocha.Context) {
    return test.test!.fullTitle();
  }

  describe("APA 7", function () {
    it("spells the organization out once, then uses the acronym", async function () {
      const id = doc(this);
      await harness.createDocument(id, APA, ON);
      await harness.cite(id, [who2020]);
      await harness.cite(id, [who2020]);
      await harness.cite(id, [who2021a]);
      assert.deepEqual(harness.texts(id), [
        "(World Health Organization [WHO], 2020)",
        "(WHO, 2020)",
        "(WHO, 2021)",
      ]);
    });

    it("moves the long form when a citation is inserted before the introducer", async function () {
      const id = doc(this);
      await harness.createDocument(id, APA, ON);
      await harness.cite(id, [who2020]);
      await harness.cite(id, [who2020]);
      await harness.cite(id, [who2021a], 0);
      assert.deepEqual(harness.texts(id), [
        "(World Health Organization [WHO], 2021)",
        "(WHO, 2020)",
        "(WHO, 2020)",
      ]);
    });

    it("keeps year suffixes for same-year works", async function () {
      const id = doc(this);
      await harness.createDocument(id, APA, ON);
      await harness.cite(id, [who2021a]);
      await harness.cite(id, [who2021b]);
      await harness.cite(id, [who2021a]);
      assert.deepEqual(harness.texts(id), [
        "(World Health Organization [WHO], 2021a)",
        "(WHO, 2021b)",
        "(WHO, 2021a)",
      ]);
    });

    it("introduces every work by the organization in the first citation", async function () {
      const id = doc(this);
      await harness.createDocument(id, APA, ON);
      await harness.cite(id, [who2021a, who2020, doe]);
      await harness.cite(id, [who2020]);
      await harness.cite(id, [who2021a]);
      assert.deepEqual(harness.texts(id), [
        "(Doe, 2017; World Health Organization [WHO], 2020, 2021)",
        "(WHO, 2020)",
        "(WHO, 2021)",
      ]);
      const state = engineState(id);
      assert.sameMembers(state.introducers, [
        String(who2020.id),
        String(who2021a.id),
      ]);
    });

    it("handles people, several organizations and organizations without an acronym", async function () {
      const id = doc(this);
      await harness.createDocument(id, APA, ON);
      await harness.cite(id, [mixed]);
      await harness.cite(id, [mixed]);
      await harness.cite(id, [joint]);
      await harness.cite(id, [joint]);
      await harness.cite(id, [worldBank]);
      await harness.cite(id, [doe]);
      assert.deepEqual(harness.texts(id), [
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
      const id = doc(this);
      await harness.createDocument(id, APA, ON);
      await harness.cite(id, [who2020]);
      await harness.cite(id, [joint]);
      await harness.exec("addEditBibliography", id);
      const bibliography = harness.texts(id)[2];
      assert.include(bibliography, "World Health Organization. (2020).");
      // Zotero versions differ on a comma before the ampersand here.
      assert.match(
        bibliography,
        /Centers for Disease Control and Prevention,? & World Health Organization\. \(2018\)\./,
      );
      assert.notInclude(bibliography, "WHO");
      assert.notInclude(bibliography, "CDC");
    });

    it("formats for Google Docs (HTML) as well as Word (RTF)", async function () {
      const id = doc(this);
      await harness.createDocument(id, APA, ON, "html");
      await harness.cite(id, [who2020]);
      await harness.cite(id, [who2020]);
      assert.deepEqual(harness.texts(id), [
        "(World Health Organization [WHO], 2020)",
        "(WHO, 2020)",
      ]);
    });

    it("stays stable across a refresh and a new session", async function () {
      const id = doc(this);
      await harness.createDocument(id, APA, ON);
      await harness.cite(id, [who2020]);
      await harness.cite(id, [who2021a]);
      await harness.cite(id, [who2020]);
      const before = harness.texts(id);
      await harness.exec("refresh", id);
      assert.deepEqual(harness.texts(id), before);
      harness.forgetSession(id);
      await harness.exec("refresh", id);
      assert.deepEqual(harness.texts(id), before);
    });

    it("works for cited items that are missing from the library", async function () {
      const id = doc(this);
      const temporary = await createItem(
        "report",
        "Soon deleted",
        [organization(WHO)],
        "2016",
        WHO_LINE,
      );
      await harness.createDocument(id, APA, ON);
      await harness.cite(id, [temporary]);
      await harness.cite(id, [temporary]);
      await temporary.eraseTx();
      harness.forgetSession(id);
      await harness.exec("refresh", id);
      assert.deepEqual(harness.texts(id), [
        "(World Health Organization [WHO], 2016)",
        "(WHO, 2016)",
      ]);
    });
  });

  describe("document acronym map", function () {
    it("gives an item without an acronym line the acronym of another cited item", async function () {
      const id = doc(this);
      await harness.createDocument(id, APA, ON);
      await harness.cite(id, [whoNoLine]);
      assert.deepEqual(harness.texts(id), [
        "(World Health Organization, 2012)",
      ]);
      await harness.cite(id, [who2020]);
      assert.deepEqual(harness.texts(id), [
        "(World Health Organization [WHO], 2012)",
        "(WHO, 2020)",
      ]);
      await harness.cite(id, [whoNoLine]);
      assert.equal(harness.texts(id)[2], "(WHO, 2012)");
    });

    it("uses the first acronym in document order when items disagree", async function () {
      const id = doc(this);
      const oms = await createItem(
        "report",
        "Rapport mondial",
        [organization(WHO)],
        "2019",
        `Author Acronym: ${WHO} = OMS`,
      );
      await harness.createDocument(id, APA, ON);
      await harness.cite(id, [who2020]);
      await harness.cite(id, [oms]);
      assert.deepEqual(harness.texts(id), [
        "(World Health Organization [WHO], 2020)",
        "(WHO, 2019)",
      ]);
      await harness.cite(id, [oms], 0);
      assert.deepEqual(harness.texts(id), [
        "(World Health Organization [OMS], 2019)",
        "(OMS, 2020)",
        "(OMS, 2019)",
      ]);
      assert.deepEqual(engineState(id).acronyms, { [WHO]: "OMS" });
    });

    it("follows edits to an item's Extra field after a refresh", async function () {
      const id = doc(this);
      const item = await createItem(
        "report",
        "Edited report",
        [organization(WHO)],
        "2011",
        WHO_LINE,
      );
      await harness.createDocument(id, APA, ON);
      await harness.cite(id, [item]);
      await harness.cite(id, [item]);
      assert.deepEqual(harness.texts(id), [
        "(World Health Organization [WHO], 2011)",
        "(WHO, 2011)",
      ]);

      await setExtra(item, `Author Acronym: ${WHO} = WHO-HQ`);
      await harness.exec("refresh", id);
      assert.deepEqual(harness.texts(id), [
        "(World Health Organization [WHO-HQ], 2011)",
        "(WHO-HQ, 2011)",
      ]);

      await setExtra(item, "");
      await harness.exec("refresh", id);
      assert.deepEqual(harness.texts(id), [
        "(World Health Organization, 2011)",
        "(World Health Organization, 2011)",
      ]);
      // The engine's abbreviation cache no longer holds the old answer.
      const abbrevs = harness.session(id).style.transform.abbrevs;
      for (const jurisdiction of Object.keys(abbrevs)) {
        assert.notProperty(abbrevs[jurisdiction]["institution-part"], WHO);
      }
    });
  });

  describe("Chicago author-date", function () {
    it("uses the acronym in citations and leads the reference with it", async function () {
      const id = doc(this);
      await harness.createDocument(id, CHICAGO_AUTHOR_DATE, ON);
      await harness.cite(id, [who2020]);
      await harness.cite(id, [joint]);
      await harness.cite(id, [worldBank]);
      await harness.cite(id, [doe]);
      await harness.exec("addEditBibliography", id);
      const texts = harness.texts(id);
      assert.deepEqual(texts.slice(0, 4), [
        "(WHO 2020)",
        "(CDC and WHO 2018)",
        "(World Bank 2014)",
        "(Doe 2017)",
      ]);
      assertFiledInOrder(texts[4], [
        "CDC (Centers for Disease Control and Prevention) and WHO (World Health Organization). 2018.",
        "Doe, John. 2017.",
        "WHO (World Health Organization). 2020.",
        "World Bank. 2014.",
      ]);
    });

    it("follows edits to the acronym in citations and the reference list", async function () {
      const id = doc(this);
      const item = await createItem(
        "report",
        "Chicago edited report",
        [organization(WHO)],
        "2010",
        WHO_LINE,
      );
      await harness.createDocument(id, CHICAGO_AUTHOR_DATE, ON);
      await harness.cite(id, [item]);
      await harness.cite(id, [doe]);
      await harness.exec("addEditBibliography", id);
      assert.equal(harness.texts(id)[0], "(WHO 2010)");
      assertFiledInOrder(harness.texts(id)[2], [
        "Doe, John. 2017.",
        "WHO (World Health Organization). 2010.",
      ]);

      await setExtra(item, `Author Acronym: ${WHO} = AAA`);
      await harness.exec("refresh", id);
      assert.equal(harness.texts(id)[0], "(AAA 2010)");
      assertFiledInOrder(harness.texts(id)[2], [
        "AAA (World Health Organization). 2010.",
        "Doe, John. 2017.",
      ]);

      await setExtra(item, "");
      await harness.exec("refresh", id);
      assert.equal(harness.texts(id)[0], "(World Health Organization 2010)");
      const bibliography = harness.texts(id)[2];
      assertFiledInOrder(bibliography, [
        "Doe, John. 2017.",
        "World Health Organization. 2010.",
      ]);
      assert.notInclude(bibliography, "AAA");
      assert.notInclude(bibliography, "(World Health Organization)");
    });

    it("gives a webpage with a short site title one key, with or without an acronym", async function () {
      const id = doc(this);
      const site = await createItem(
        "webpage",
        "Observatory page",
        [organization(WHO)],
        "2024",
        `Container Title Short: GHO\n${WHO_LINE}`,
      );
      site.setField("websiteTitle", "Global Health Observatory");
      site.setField("url", "https://example.org/gho");
      await site.saveTx();
      await harness.createDocument(id, CHICAGO_AUTHOR_DATE, ON);
      await harness.cite(id, [site]);
      await harness.exec("addEditBibliography", id);
      assert.equal(harness.texts(id)[0], "(WHO 2024)");
      const keyed = harness.texts(id)[1];
      assert.include(keyed, "WHO (World Health Organization). 2024.");
      // The site name stays in the source instead of a second key.
      assert.include(keyed, "Global Health Observatory. https://");
      assert.notInclude(keyed, "(Global Health Observatory)");

      // Without the acronym line, upstream's own key is kept.
      await setExtra(site, "Container Title Short: GHO");
      await harness.exec("refresh", id);
      assert.equal(harness.texts(id)[0], "(World Health Organization 2024)");
      const upstream = harness.texts(id)[1];
      assert.include(
        upstream,
        "World Health Organization (Global Health Observatory). 2024.",
      );
      assert.notInclude(upstream, "Global Health Observatory. https://");
    });
  });

  describe("organization that is not the author", function () {
    // Substitution case: an item with an organization editor and no author.
    // The styles render the editor in place of the author.
    it("APA renders the acronym for an organization editor", async function () {
      const id = doc(this);
      const edited = await createItem(
        "book",
        "Edited handbook",
        [organization(WHO, "editor")],
        "2015",
        WHO_LINE,
      );
      await harness.createDocument(id, APA, ON);
      await harness.cite(id, [edited]);
      await harness.cite(id, [edited]);
      await harness.exec("addEditBibliography", id);
      const texts = harness.texts(id);
      assert.deepEqual(texts.slice(0, 2), [
        "(World Health Organization [WHO], 2015)",
        "(WHO, 2015)",
      ]);
      assert.notInclude(texts[2], "WHO");
    });

    it("Chicago author-date renders the acronym for an organization editor", async function () {
      const id = doc(this);
      const edited = await createItem(
        "book",
        "Edited handbook for Chicago",
        [organization(WHO, "editor")],
        "2015",
        WHO_LINE,
      );
      await harness.createDocument(id, CHICAGO_AUTHOR_DATE, ON);
      await harness.cite(id, [edited]);
      await harness.exec("addEditBibliography", id);
      const texts = harness.texts(id);
      assert.equal(texts[0], "(WHO 2015)");
      assert.include(texts[1], "WHO (World Health Organization), ed. 2015.");
    });
  });

  function engineState(id: string) {
    const state = (Zotero as any).ZotAcronym.api.engine.getDocumentState(
      harness.sessionID(id),
    );
    assert.exists(state, "the document uses the acronym engine");
    return state;
  }

  /** Check that each entry is present and they appear in this order. */
  function assertFiledInOrder(bibliography: string, starts: string[]) {
    const lines = entries(bibliography);
    const positions = starts.map((start) =>
      lines.findIndex((line) => line.includes(start)),
    );
    assert.notInclude(positions, -1, bibliography);
    assert.deepEqual(
      positions,
      [...positions].sort((a, b) => a - b),
      `entries are filed in this order:\n${bibliography}`,
    );
  }
});
