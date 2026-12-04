import { assert } from "chai";
import { IntegrationHarness } from "../helpers/dummyDocument";
import {
  APA,
  DOC_PREF,
  NO_VARIANT,
  ON,
  WHO,
  WHO_LINE,
  Z,
  createItem,
  engineApi,
  organization,
} from "../helpers/fixtures";

/**
 * Installation, uninstall and fail-open behaviour of the adapter that the
 * running plugin installed at startup.
 */

const STANDARD = [
  "(World Health Organization, 2020)",
  "(World Health Organization, 2020)",
];
const ACRONYMS = ["(World Health Organization [WHO], 2020)", "(WHO, 2020)"];

const WRAPPED = [
  "setData",
  "setDocPrefs",
  "_updateCitations",
  "restoreProcessorState",
] as const;

function sessionMethods() {
  const Session = Z.Integration.Session.prototype;
  return WRAPPED.map((name) => Session[name]);
}

describe("engine safety", function () {
  this.timeout(120000);

  const harness = new IntegrationHarness();
  let who2020: Zotero.Item;

  before(async function () {
    await Zotero.Schema.schemaUpdatePromise;
    await Zotero.Styles.init();
    who2020 = await createItem(
      "report",
      "Safety report",
      [organization(WHO)],
      "2020",
      WHO_LINE,
    );
    harness.install();
  });

  after(async function () {
    engineApi().testing.injectFault(null);
    if (!engineApi().installed) {
      await engineApi().testing.start();
    }
    harness.uninstall();
  });

  afterEach(function () {
    engineApi().testing.injectFault(null);
  });

  async function citeTwice(id: string, prefs: Record<string, string> = ON) {
    await harness.createDocument(id, APA, prefs);
    await harness.cite(id, [who2020]);
    await harness.cite(id, [who2020]);
    return harness.texts(id);
  }

  describe("API", function () {
    it("reports that the adapter is installed", function () {
      const api = engineApi();
      assert.isTrue(api.installed);
      assert.equal(api.docPref, DOC_PREF);
      assert.isTrue(api.hasVariant(APA));
      assert.isTrue(
        api.hasVariant("http://www.zotero.org/styles/chicago-author-date"),
      );
      assert.isFalse(api.hasVariant(NO_VARIANT));
    });

    it("describes a document session that uses the acronym engine", async function () {
      const id = this.test!.fullTitle();
      await citeTwice(id);
      assert.deepEqual(engineApi().getDocumentState(harness.sessionID(id)), {
        acronyms: { [WHO]: "WHO" },
        introducers: [String(who2020.id)],
      });
      assert.isUndefined(engineApi().getDocumentState("no such session"));
    });
  });

  describe("uninstall", function () {
    it("restores Zotero's exact functions and installs again", async function () {
      const displayDialog = Z.Integration.displayDialog;
      const wrapped = sessionMethods();
      engineApi().testing.stop();
      assert.isFalse(engineApi().installed);
      const originals = sessionMethods();
      originals.forEach((fn, i) => {
        assert.typeOf(fn, "function");
        assert.notStrictEqual(fn, wrapped[i], WRAPPED[i]);
      });
      await engineApi().testing.start();
      assert.isTrue(engineApi().installed);
      engineApi().testing.stop();
      assert.deepEqual(sessionMethods(), originals);
      await engineApi().testing.start();
      assert.equal(Z.Integration.displayDialog, displayDialog);
    });

    it("drops sessions with an acronym engine, so documents fall back and recover", async function () {
      const id = this.test!.fullTitle();
      assert.deepEqual(await citeTwice(id), ACRONYMS);
      const sessionID = harness.sessionID(id)!;
      assert.property(Z.Integration.sessions, sessionID);

      engineApi().testing.stop();
      try {
        assert.notProperty(Z.Integration.sessions, sessionID);
        await harness.exec("refresh", id);
        assert.deepEqual(harness.texts(id), STANDARD);
        // The document keeps its setting for when the plugin returns.
        assert.equal(harness.storedPrefs(id)[DOC_PREF], "on");
      } finally {
        await engineApi().testing.start();
      }
      await harness.exec("refresh", id);
      assert.deepEqual(harness.texts(id), ACRONYMS);
    });

    it("leaves a wrapper that other code wrapped again in place as pass-through", async function () {
      const Session = Z.Integration.Session.prototype;
      const ours = Session.setData;
      const theirs = function (this: any, ...args: any[]) {
        return ours.apply(this, args);
      };
      Session.setData = theirs;
      try {
        engineApi().testing.stop();
        assert.strictEqual(Session.setData, theirs);
        const id = this.test!.fullTitle();
        assert.deepEqual(await citeTwice(id), STANDARD);
      } finally {
        Session.setData = ours;
        await engineApi().testing.start();
      }
      assert.deepEqual(
        await citeTwice(`${this.test!.fullTitle()} again`),
        ACRONYMS,
      );
    });
  });

  describe("fail open", function () {
    for (const point of [
      "setData",
      "updateCitations",
      "retrieveItem",
      "getAbbreviation",
    ]) {
      it(`falls back to Zotero's output after an error in ${point}`, async function () {
        engineApi().testing.injectFault(point);
        const id = this.test!.fullTitle();
        assert.deepEqual(await citeTwice(id), STANDARD);
        await harness.exec("refresh", id);
        assert.deepEqual(harness.texts(id), STANDARD);
        assert.isUndefined(engineApi().getDocumentState(harness.sessionID(id)));
        // The document keeps its setting.
        assert.equal(harness.storedPrefs(id)[DOC_PREF], "on");
      });
    }

    it("falls back mid-document and keeps the document consistent", async function () {
      const id = this.test!.fullTitle();
      assert.deepEqual(await citeTwice(id), ACRONYMS);
      engineApi().testing.injectFault("updateCitations");
      await harness.cite(id, [who2020]);
      assert.deepEqual(harness.texts(id), [...STANDARD, STANDARD[0]]);
    });

    it("leaves the setting alone after an error in setDocPrefs", async function () {
      const id = this.test!.fullTitle();
      await citeTwice(id, {});
      engineApi().testing.injectFault("setDocPrefs");
      harness.docPrefs = {
        style: APA,
        locale: "en-US",
        fieldType: "Field",
        automaticJournalAbbreviations: false,
        useEndnotes: 0,
        [DOC_PREF]: "on",
      };
      await harness.exec("setDocPrefs", id);
      assert.deepEqual(harness.texts(id), STANDARD);
      assert.notProperty(harness.storedPrefs(id), DOC_PREF);
    });

    it("passes errors from Zotero's own functions through unchanged", async function () {
      const id = this.test!.fullTitle();
      await citeTwice(id);
      const session = harness.session(id);
      const displayDialog = Z.Integration.displayDialog;
      // An empty style makes Zotero's setDocPrefs report a cancelled dialog.
      harness.docPrefs = { style: "", fieldType: "Field" };
      let error: any;
      try {
        await session.setDocPrefs();
      } catch (e) {
        error = e;
      }
      assert.instanceOf(error, Z.Exception.UserCancelled);
      // The hook on displayDialog is gone again.
      assert.strictEqual(Z.Integration.displayDialog, displayDialog);
    });
  });
});
