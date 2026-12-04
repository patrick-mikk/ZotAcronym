import { assert } from "chai";
import { IntegrationHarness } from "../helpers/dummyDocument";
import { IO_AVAILABLE, IO_SETTING } from "../../src/engine/sessionAdapter";
import {
  APA,
  DOC_PREF,
  NO_VARIANT,
  OFF,
  ON,
  WHO,
  WHO_LINE,
  createItem,
  engineApi,
  organization,
  setDefaultEnabled,
} from "../helpers/fixtures";

/**
 * The per-document setting: off, missing and unknown styles leave Zotero's
 * output unchanged, Document Preferences switches it, and new documents
 * follow the default preference.
 */

const STANDARD = [
  "(World Health Organization, 2020)",
  "(World Health Organization, 2020)",
];
const ACRONYMS = ["(World Health Organization [WHO], 2020)", "(WHO, 2020)"];

const DIALOG = {
  style: APA,
  locale: "en-US",
  fieldType: "Field",
  automaticJournalAbbreviations: false,
  useEndnotes: 0,
};

describe("engine setting", function () {
  this.timeout(120000);

  const harness = new IntegrationHarness();
  let who2020: Zotero.Item;
  let who2021: Zotero.Item;

  before(async function () {
    await Zotero.Schema.schemaUpdatePromise;
    await Zotero.Styles.init();
    who2020 = await createItem(
      "report",
      "Setting report",
      [organization(WHO)],
      "2020",
      WHO_LINE,
    );
    who2021 = await createItem(
      "report",
      "Setting report two",
      [organization(WHO)],
      "2021",
      WHO_LINE,
    );
    harness.install();
  });

  after(function () {
    harness.uninstall();
    setDefaultEnabled(undefined);
  });

  beforeEach(function () {
    harness.docPrefs = { ...DIALOG };
    setDefaultEnabled(undefined);
  });

  /** Cite and build a bibliography, and return every field's text. */
  async function render(
    id: string,
    styleID: string,
    prefs: Record<string, string>,
    format = "rtf",
  ) {
    await harness.createDocument(id, styleID, prefs, format);
    await harness.cite(id, [who2020]);
    await harness.cite(id, [who2021, who2020]);
    await harness.cite(id, [who2020]);
    await harness.exec("addEditBibliography", id);
    return harness.texts(id);
  }

  describe("output identical to Zotero's own", function () {
    const stock: Record<string, string[]> = {};

    before(async function () {
      // Render with the adapter removed, as Zotero does without the plugin.
      engineApi().testing.stop();
      try {
        for (const format of ["rtf", "html"]) {
          stock[`apa ${format}`] = await render(
            `stock apa ${format}`,
            APA,
            ON,
            format,
          );
          stock[`other ${format}`] = await render(
            `stock other ${format}`,
            NO_VARIANT,
            ON,
            format,
          );
        }
      } finally {
        await engineApi().testing.start();
      }
      assert.isTrue(engineApi().installed);
    });

    for (const format of ["rtf", "html"]) {
      it(`when the setting is off or missing (${format})`, async function () {
        for (const [name, prefs] of [
          ["off", OFF],
          ["missing", {}],
          ["true", { [DOC_PREF]: "true" }],
        ] as const) {
          const id = `${this.test!.fullTitle()} ${name}`;
          assert.deepEqual(
            await render(id, APA, prefs, format),
            stock[`apa ${format}`],
            name,
          );
          assert.isUndefined(
            engineApi().getDocumentState(harness.sessionID(id)),
          );
        }
      });

      it(`for a style without a variant (${format})`, async function () {
        const id = this.test!.fullTitle();
        assert.deepEqual(
          await render(id, NO_VARIANT, ON, format),
          stock[`other ${format}`],
        );
        assert.notInclude(stock[`other ${format}`].join(), "WHO");
      });
    }
  });

  describe("Document Preferences", function () {
    it("switches on, off and on again and saves the choice", async function () {
      const id = this.test!.fullTitle();
      await harness.createDocument(id, APA);
      await harness.cite(id, [who2020]);
      await harness.cite(id, [who2020]);
      assert.deepEqual(harness.texts(id), STANDARD);

      for (const value of ["on", "off", "on"]) {
        harness.docPrefs = { ...DIALOG, [DOC_PREF]: value };
        await harness.exec("setDocPrefs", id);
        assert.deepEqual(
          harness.texts(id),
          value === "on" ? ACRONYMS : STANDARD,
          value,
        );
        assert.equal(harness.storedPrefs(id)[DOC_PREF], value);
        assert.include(harness.applications[id].doc.data, `value="${value}"`);
      }
    });

    it("keeps the setting when the dialog does not send one", async function () {
      const id = this.test!.fullTitle();
      await harness.createDocument(id, APA, ON);
      await harness.cite(id, [who2020]);
      await harness.cite(id, [who2020]);
      await harness.exec("setDocPrefs", id);
      assert.deepEqual(harness.texts(id), ACRONYMS);
      assert.equal(harness.storedPrefs(id)[DOC_PREF], "on");
    });

    /** Run Document Preferences and return what the dialog was given. */
    async function dialogInput(id: string) {
      let seen: Record<string, unknown> = {};
      const Z = Zotero as any;
      const stub = Z.Integration.displayDialog;
      Z.Integration.displayDialog = function (
        url: string,
        options: unknown,
        io: any,
      ) {
        seen = {
          [IO_SETTING]: io[IO_SETTING],
          [IO_AVAILABLE]: io[IO_AVAILABLE],
        };
        return stub.call(this, url, options, io);
      };
      try {
        await harness.exec("setDocPrefs", id);
      } finally {
        Z.Integration.displayDialog = stub;
      }
      return seen;
    }

    it("always gives the dialog the setting as on or off, and availability", async function () {
      for (const [name, prefs, expected] of [
        ["on", ON, "on"],
        ["off", OFF, "off"],
        ["missing", {}, "off"],
      ] as const) {
        const id = `${this.test!.fullTitle()} ${name}`;
        await harness.createDocument(id, APA, prefs);
        await harness.cite(id, [who2020]);
        assert.deepEqual(
          await dialogInput(id),
          { [IO_SETTING]: expected, [IO_AVAILABLE]: true },
          name,
        );
      }
      for (const [name, enabled, expected] of [
        ["default on", true, "on"],
        ["default off", false, "off"],
      ] as const) {
        setDefaultEnabled(enabled);
        const id = `${this.test!.fullTitle()} new ${name}`;
        harness.createEmptyDocument(id);
        assert.deepEqual(
          await dialogInput(id),
          { [IO_SETTING]: expected, [IO_AVAILABLE]: true },
          name,
        );
      }
    });

    it("ignores dialog answers other than on and off", async function () {
      const id = this.test!.fullTitle();
      await harness.createDocument(id, APA, ON);
      await harness.cite(id, [who2020]);
      await harness.cite(id, [who2020]);
      for (const value of [true, false, "yes", undefined, null]) {
        harness.docPrefs = { ...DIALOG, [IO_SETTING]: value };
        await harness.exec("setDocPrefs", id);
        assert.equal(harness.storedPrefs(id)[DOC_PREF], "on", String(value));
        assert.deepEqual(harness.texts(id), ACRONYMS, String(value));
      }
    });

    it("switches when only the style changes to one with a variant", async function () {
      const id = this.test!.fullTitle();
      await harness.createDocument(id, NO_VARIANT, ON);
      await harness.cite(id, [who2020]);
      await harness.cite(id, [who2020]);
      assert.notInclude(harness.texts(id).join(), "WHO");
      await harness.exec("setDocPrefs", id);
      assert.deepEqual(harness.texts(id), ACRONYMS);
    });
  });

  describe("defaults", function () {
    it("turns the setting on for a new document when the default is on", async function () {
      const id = this.test!.fullTitle();
      harness.createEmptyDocument(id);
      await harness.cite(id, [who2020]);
      await harness.cite(id, [who2020]);
      assert.equal(harness.storedPrefs(id)[DOC_PREF], "on");
      assert.deepEqual(harness.texts(id), ACRONYMS);
    });

    it("also through the Document Preferences command", async function () {
      const id = this.test!.fullTitle();
      harness.createEmptyDocument(id);
      await harness.exec("setDocPrefs", id);
      assert.equal(harness.storedPrefs(id)[DOC_PREF], "on");
      await harness.cite(id, [who2020]);
      await harness.cite(id, [who2020]);
      assert.deepEqual(harness.texts(id), ACRONYMS);
    });

    it("leaves a new document off when the default is off", async function () {
      setDefaultEnabled(false);
      const id = this.test!.fullTitle();
      harness.createEmptyDocument(id);
      await harness.cite(id, [who2020]);
      await harness.cite(id, [who2020]);
      // A new document records its answer, so it stays off later even if
      // the default changes.
      assert.equal(harness.storedPrefs(id)[DOC_PREF], "off");
      assert.deepEqual(harness.texts(id), STANDARD);
    });

    it("lets an explicit dialog value win over the default", async function () {
      const id = this.test!.fullTitle();
      harness.createEmptyDocument(id);
      harness.docPrefs = { ...DIALOG, [DOC_PREF]: "off" };
      await harness.cite(id, [who2020]);
      await harness.cite(id, [who2020]);
      assert.equal(harness.storedPrefs(id)[DOC_PREF], "off");
      assert.deepEqual(harness.texts(id), STANDARD);
    });

    it("leaves an existing document without the setting off", async function () {
      const id = this.test!.fullTitle();
      await harness.createDocument(id, APA);
      await harness.cite(id, [who2020]);
      await harness.cite(id, [who2020]);
      await harness.exec("setDocPrefs", id);
      assert.notProperty(harness.storedPrefs(id), DOC_PREF);
      assert.deepEqual(harness.texts(id), STANDARD);
    });
  });

  describe("document contents", function () {
    // Zotero writes XML (current) or JSON (dataVersion 4, older documents).
    for (const dataVersion of [undefined, 4]) {
      it(`keeps the setting in the ${dataVersion ? "JSON" : "XML"} document format`, function () {
        for (const value of ["on", "off"]) {
          const data = new (Zotero as any).Integration.DocumentData();
          data.style = { styleID: APA, locale: "en-US", hasBibliography: true };
          data.prefs = { fieldType: "Field", noteType: 0, [DOC_PREF]: value };
          data.sessionID = "session";
          if (dataVersion) {
            data.dataVersion = dataVersion;
          }
          const saved = data.serialize();
          assert.equal(saved.startsWith("{"), !!dataVersion);
          const read = new (Zotero as any).Integration.DocumentData(saved);
          assert.equal(read.prefs[DOC_PREF], value);
        }
      });
    }

    it("stores the acronym line with the citation and nothing internal", async function () {
      const id = this.test!.fullTitle();
      await render(id, APA, ON);
      const { doc } = harness.applications[id];
      for (const field of doc.fields) {
        assert.notMatch(field.code, /zotacronym/i);
      }
      assert.include(doc.fields[0].code, WHO_LINE);
      assert.notInclude(doc.data, "zotacronym-intro");
    });

    it("adds only the setting to the document data", async function () {
      const plain = `${this.test!.fullTitle()} plain`;
      const id = this.test!.fullTitle();
      await render(plain, APA, {});
      await render(id, APA, ON);
      const plainPrefs = harness.storedPrefs(plain);
      const prefs = harness.storedPrefs(id);
      assert.equal(prefs[DOC_PREF], "on");
      delete prefs[DOC_PREF];
      assert.deepEqual(prefs, plainPrefs);
      // The rest of the document data matches too, apart from the session.
      const strip = (data: string) =>
        data
          .replace(/<session id="[^"]*"\/>/, "")
          .replace(/<pref name="zotAcronym" value="on"\/>/, "");
      assert.equal(
        strip(harness.applications[id].doc.data),
        strip(harness.applications[plain].doc.data),
      );
    });
  });
});
