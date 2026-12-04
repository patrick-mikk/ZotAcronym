import { assert } from "chai";
import {
  DummyApplication,
  DummyField,
  IntegrationHarness,
} from "../helpers/dummyDocument";
import {
  APA,
  CHICAGO_AUTHOR_DATE,
  DOC_PREF,
  OFF,
  ON,
  WHO,
  WHO_LINE,
  createItem,
  engineApi,
  loggedErrors,
  organization,
  person,
} from "../helpers/fixtures";

/**
 * Situations real documents get into that the basic rendering tests do
 * not cover: several documents at once, copied documents, style switches,
 * bibliography edits, the citation dialog preview, items deleted while a
 * document is open, notes moved around and other locales.
 */

const CHICAGO_NOTES = "http://www.zotero.org/styles/chicago-notes-bibliography";

const ACRONYMS = ["(World Health Organization [WHO], 2020)", "(WHO, 2020)"];
const STANDARD = [
  "(World Health Organization, 2020)",
  "(World Health Organization, 2020)",
];

/** Text without HTML tags, for documents in Google Docs' HTML format. */
const plain = (text: string) => text.replace(/<[^>]+>/g, "");

describe("engine robustness", function () {
  this.timeout(120000);

  const harness = new IntegrationHarness();
  let who2020: Zotero.Item;
  let who2021: Zotero.Item;
  let doe: Zotero.Item;

  before(async function () {
    await Zotero.Schema.schemaUpdatePromise;
    await Zotero.Styles.init();
    who2020 = await createItem(
      "report",
      "Robust report",
      [organization(WHO)],
      "2020",
      WHO_LINE,
    );
    who2021 = await createItem(
      "report",
      "Robust report two",
      [organization(WHO)],
      "2021",
      WHO_LINE,
    );
    doe = await createItem(
      "book",
      "Robust book",
      [person("John", "Doe")],
      "2017",
    );
    harness.install();
  });

  after(function () {
    harness.editBibliography = undefined;
    harness.uninstall();
  });

  afterEach(function () {
    harness.editBibliography = undefined;
  });

  const dialog = (style: string, extra: Record<string, unknown> = {}) => ({
    style,
    locale: "en-US",
    fieldType: "Field",
    automaticJournalAbbreviations: false,
    useEndnotes: 0,
    ...extra,
  });

  /** Run `fn` and check that nothing reported an error. */
  async function cleanly(ids: string[], fn: () => Promise<unknown>) {
    const errors = await loggedErrors(fn);
    assert.deepEqual(errors, [], "logged errors");
    for (const id of ids) {
      assert.deepEqual(harness.alerts(id), [], `alerts in ${id}`);
    }
  }

  it("keeps documents with different settings and styles apart", async function () {
    const title = this.test!.fullTitle();
    const on = `${title} APA on`;
    const off = `${title} APA off`;
    const chicago = `${title} Chicago on`;
    await harness.createDocument(on, APA, ON);
    await harness.createDocument(off, APA, OFF);
    await harness.createDocument(chicago, CHICAGO_AUTHOR_DATE, ON);
    await cleanly([on, off, chicago], async () => {
      for (let round = 0; round < 2; round++) {
        for (const id of [on, off, chicago]) {
          await harness.cite(id, [who2020]);
        }
      }
      for (const id of [chicago, off, on]) {
        await harness.exec("refresh", id);
      }
    });
    assert.deepEqual(harness.texts(on), ACRONYMS);
    assert.deepEqual(harness.texts(off), STANDARD);
    assert.deepEqual(harness.texts(chicago), ["(WHO 2020)", "(WHO 2020)"]);
  });

  it("handles a copy of a document that shares its session", async function () {
    const original = `${this.test!.fullTitle()} original`;
    const copy = `${this.test!.fullTitle()} copy`;
    await harness.createDocument(original, APA, ON);
    await harness.cite(original, [who2020]);
    await harness.cite(original, [who2020]);

    // "Save As": the same document data, so the same Zotero session.
    const application = new DummyApplication("rtf");
    const source = harness.applications[original].doc;
    application.doc.data = source.data;
    application.doc.fields = source.fields.map((field) => {
      const clone = new DummyField(application.doc);
      clone.code = field.code;
      clone.text = field.text;
      return clone;
    });
    harness.applications[copy] = application;
    assert.equal(harness.sessionID(copy), harness.sessionID(original));

    await cleanly([original, copy], async () => {
      await harness.cite(copy, [who2021], 0);
      await harness.exec("refresh", original);
      await harness.exec("refresh", copy);
      await harness.cite(original, [doe]);
    });
    assert.deepEqual(harness.texts(copy), [
      "(World Health Organization [WHO], 2021)",
      "(WHO, 2020)",
      "(WHO, 2020)",
    ]);
    assert.deepEqual(harness.texts(original), [...ACRONYMS, "(Doe, 2017)"]);
  });

  it("switches between two variant styles and back", async function () {
    const id = this.test!.fullTitle();
    await harness.createDocument(id, APA, ON);
    await harness.cite(id, [who2020]);
    await harness.cite(id, [who2020]);
    await cleanly([id], async () => {
      harness.docPrefs = dialog(CHICAGO_AUTHOR_DATE);
      await harness.exec("setDocPrefs", id);
      assert.deepEqual(harness.texts(id), ["(WHO 2020)", "(WHO 2020)"]);
      harness.docPrefs = dialog(APA);
      await harness.exec("setDocPrefs", id);
    });
    assert.deepEqual(harness.texts(id), ACRONYMS);
    assert.equal(harness.storedPrefs(id)[DOC_PREF], "on");
  });

  it("follows uncited items added and removed in the bibliography editor", async function () {
    const id = this.test!.fullTitle();
    const uncited = await createItem(
      "report",
      "Only in the bibliography",
      [organization("Pan American Health Organization")],
      "2019",
      "Author Acronym: Pan American Health Organization = PAHO",
    );
    await harness.createDocument(id, CHICAGO_AUTHOR_DATE, ON);
    await harness.cite(id, [doe]);
    await harness.exec("addEditBibliography", id);
    assert.notInclude(harness.texts(id)[1], "PAHO");

    await cleanly([id], async () => {
      harness.editBibliography = (io) => io.add(uncited.id);
      await harness.exec("addEditBibliography", id);
    });
    assert.include(
      harness.texts(id)[1],
      "PAHO (Pan American Health Organization). 2019.",
    );
    assert.deepEqual(
      engineApi().getDocumentState(harness.sessionID(id))?.acronyms,
      { "Pan American Health Organization": "PAHO" },
    );

    await cleanly([id], async () => {
      harness.editBibliography = (io) => io.remove(uncited.id);
      await harness.exec("addEditBibliography", id);
    });
    assert.notInclude(harness.texts(id)[1], "Pan American");
    harness.forgetSession(id);
    await harness.exec("refresh", id);
    assert.notInclude(harness.texts(id)[1], "Pan American");
  });

  it("previews citations in the citation dialog without errors", async function () {
    for (const styleID of [APA, CHICAGO_AUTHOR_DATE, CHICAGO_NOTES]) {
      const id = `${this.test!.fullTitle()} ${styleID}`;
      await harness.createDocument(id, styleID, ON, "html");
      await cleanly([id], async () => {
        await harness.cite(id, [who2020]);
        assert.isUndefined(harness.previewError, "first preview");
        assert.include(plain(harness.lastPreview!), WHO.split(" ")[0]);
        await harness.cite(id, [who2021, doe]);
        assert.isUndefined(harness.previewError, "second preview");
        // WHO is introduced by then, so the preview uses the acronym.
        assert.include(plain(harness.lastPreview!), "WHO");
      });
    }
  });

  it("keeps rendering an item deleted while the document is open", async function () {
    const id = this.test!.fullTitle();
    const temporary = await createItem(
      "report",
      "Deleted while open",
      [organization(WHO)],
      "2016",
      WHO_LINE,
    );
    await harness.createDocument(id, APA, ON);
    await harness.cite(id, [temporary]);
    await harness.cite(id, [temporary]);
    await temporary.eraseTx();
    await cleanly([id], () => harness.exec("refresh", id));
    assert.deepEqual(harness.texts(id), [
      "(World Health Organization [WHO], 2016)",
      "(WHO, 2016)",
    ]);
  });

  it("notices changed creators of an item it has read before", async function () {
    const id = this.test!.fullTitle();
    const item = await createItem(
      "report",
      "Creator changes",
      [organization(WHO)],
      "2015",
      WHO_LINE,
    );
    await harness.createDocument(id, APA, ON);
    await harness.cite(id, [item]);
    await harness.cite(id, [item]);
    assert.deepEqual(harness.texts(id), [
      "(World Health Organization [WHO], 2015)",
      "(WHO, 2015)",
    ]);
    // Same Extra field, different author: the item is read again.
    item.setCreators([organization("World Bank")] as any);
    await item.saveTx();
    await cleanly([id], () => harness.exec("refresh", id));
    assert.deepEqual(harness.texts(id), [
      "(World Bank, 2015)",
      "(World Bank, 2015)",
    ]);
    item.setCreators([organization(WHO)] as any);
    await item.saveTx();
    await cleanly([id], () => harness.exec("refresh", id));
    assert.deepEqual(harness.texts(id), [
      "(World Health Organization [WHO], 2015)",
      "(WHO, 2015)",
    ]);
  });

  it("moves the introduction with notes that are moved in the document", async function () {
    const id = this.test!.fullTitle();
    await harness.createDocument(id, CHICAGO_NOTES, ON, "html");
    await harness.cite(id, [who2020]);
    await harness.cite(id, [who2021]);
    const before = harness.texts(id).map(plain);
    assert.match(
      before[0],
      /^World Health Organization \(WHO\), Robust Report \(/,
    );
    assert.match(before[1], /^WHO, Robust Report Two \(/);

    // Cut the second note and paste it before the first.
    const { doc } = harness.applications[id];
    doc.fields.unshift(doc.fields.pop()!);
    await cleanly([id], () => harness.exec("refresh", id));
    const after = harness.texts(id).map(plain);
    assert.match(
      after[0],
      /^World Health Organization \(WHO\), Robust Report Two \(/,
    );
    assert.match(after[1], /^WHO, Robust Report \(/);
  });

  for (const locale of ["de-DE", "fr-FR", "en-GB"]) {
    it(`renders acronyms in the ${locale} locale`, async function () {
      const apa = `${this.test!.fullTitle()} APA`;
      const chicago = `${this.test!.fullTitle()} Chicago`;
      await harness.createDocument(apa, APA, ON, "rtf", locale);
      await harness.createDocument(
        chicago,
        CHICAGO_AUTHOR_DATE,
        ON,
        "rtf",
        locale,
      );
      await cleanly([apa, chicago], async () => {
        for (const id of [apa, chicago]) {
          await harness.cite(id, [who2020]);
          await harness.cite(id, [who2020]);
        }
      });
      assert.deepEqual(harness.texts(apa), ACRONYMS);
      assert.deepEqual(harness.texts(chicago), ["(WHO 2020)", "(WHO 2020)"]);
    });
  }
});
