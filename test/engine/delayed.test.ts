import { assert } from "chai";
import { IntegrationHarness } from "../helpers/dummyDocument";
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
} from "../helpers/fixtures";

/**
 * Zotero's delayed citation update mode ("Automatically update citations"
 * off in Document Preferences). New citations are written with a preview
 * from the engine and marked as not updated; nothing is reformatted until
 * the user runs Refresh. See Interface.addEditCitation and
 * Session.writeDelayedCitation in Zotero's integration.js.
 */

const DELAYED = { delayCitationUpdates: true };

const DIALOG = {
  style: APA,
  locale: "en-US",
  fieldType: "Field",
  automaticJournalAbbreviations: false,
  useEndnotes: 0,
  delayCitationUpdates: true,
};

describe("engine with delayed citation updates", function () {
  this.timeout(120000);

  const harness = new IntegrationHarness();
  let who2020: Zotero.Item;
  let who2021: Zotero.Item;
  let whoNoLine: Zotero.Item;

  before(async function () {
    await Zotero.Schema.schemaUpdatePromise;
    await Zotero.Styles.init();
    who2020 = await createItem(
      "report",
      "Delayed report",
      [organization(WHO)],
      "2020",
      WHO_LINE,
    );
    who2021 = await createItem(
      "report",
      "Delayed report two",
      [organization(WHO)],
      "2021",
      WHO_LINE,
    );
    whoNoLine = await createItem(
      "report",
      "Delayed report without a line",
      [organization(WHO)],
      "2012",
    );
    harness.install();
  });

  after(function () {
    harness.uninstall();
  });

  beforeEach(function () {
    harness.docPrefs = { ...DIALOG };
  });

  /**
   * Field texts without the RTF wrapper Zotero puts around citations in
   * delayed mode: a dashed underline for citations not yet updated, and
   * `\ulclear` once Refresh has formatted them.
   */
  function texts(id: string) {
    return harness
      .texts(id)
      .map((text) =>
        text.replace(/^\{\\rtf \\ul(?:clear|dash)\{(.*)\}\}$/s, "$1"),
      );
  }

  /** Run `fn` and check that neither Zotero nor the plugin reported errors. */
  async function cleanly(id: string, fn: () => Promise<unknown>) {
    const errors = await loggedErrors(fn);
    assert.deepEqual(errors, [], "logged errors");
    assert.deepEqual(harness.alerts(id), [], "alerts in the document");
  }

  it("puts introducers right after Refresh, including an earlier insertion", async function () {
    const id = this.test!.fullTitle();
    await harness.createDocument(id, APA, { ...ON, ...DELAYED });
    await cleanly(id, async () => {
      await harness.cite(id, [who2020]);
      await harness.cite(id, [who2020]);
      await harness.cite(id, [who2021], 0);
      await harness.cite(id, [whoNoLine]);
    });
    // Delayed citations are previews, formatted out of context: each one
    // names the organization, in its long or short form.
    for (const text of texts(id)) {
      assert.match(text, /^\((World Health Organization|WHO)\b/);
    }
    await cleanly(id, () => harness.exec("refresh", id));
    assert.deepEqual(texts(id), [
      "(World Health Organization [WHO], 2021)",
      "(WHO, 2020)",
      "(WHO, 2020)",
      "(WHO, 2012)",
    ]);
    // Later delayed insertions after a refresh, then a refresh in a fresh
    // session (as after reopening the document).
    await cleanly(id, async () => {
      await harness.cite(id, [whoNoLine], 0);
      harness.forgetSession(id);
      await harness.exec("refresh", id);
    });
    assert.deepEqual(texts(id), [
      "(World Health Organization [WHO], 2012)",
      "(WHO, 2021)",
      "(WHO, 2020)",
      "(WHO, 2020)",
      "(WHO, 2012)",
    ]);
  });

  it("adds a correct bibliography in delayed mode (Chicago author-date)", async function () {
    const id = this.test!.fullTitle();
    await harness.createDocument(id, CHICAGO_AUTHOR_DATE, {
      ...ON,
      ...DELAYED,
    });
    await cleanly(id, async () => {
      await harness.cite(id, [who2020]);
      await harness.cite(id, [whoNoLine]);
      await harness.exec("addEditBibliography", id);
    });
    const out = texts(id);
    assert.deepEqual(out.slice(0, 2), ["(WHO 2020)", "(WHO 2012)"]);
    assert.include(out[2], "WHO (World Health Organization). 2012.");
    assert.include(out[2], "WHO (World Health Organization). 2020.");
  });

  it("applies a Document Preferences change at the next Refresh, as Zotero does for its own options", async function () {
    const id = this.test!.fullTitle();
    await harness.createDocument(id, APA, { ...OFF, ...DELAYED });
    await cleanly(id, async () => {
      await harness.cite(id, [who2020]);
      await harness.cite(id, [who2020]);
      await harness.exec("refresh", id);
    });
    const standard = texts(id);
    assert.deepEqual(standard, [
      "(World Health Organization, 2020)",
      "(World Health Organization, 2020)",
    ]);

    harness.docPrefs = { ...DIALOG, [DOC_PREF]: "on" };
    await cleanly(id, () => harness.exec("setDocPrefs", id));
    assert.equal(harness.storedPrefs(id)[DOC_PREF], "on");
    // Zotero skips the document update in delayed mode unless the style
    // or the note type changed.
    assert.deepEqual(texts(id), standard);

    // A delayed insertion before the refresh works with the new engine.
    await cleanly(id, () => harness.cite(id, [who2021]));
    assert.match(texts(id)[2], /^\((World Health Organization|WHO)\b/);

    await cleanly(id, () => harness.exec("refresh", id));
    assert.deepEqual(texts(id), [
      "(World Health Organization [WHO], 2020)",
      "(WHO, 2020)",
      "(WHO, 2021)",
    ]);
    assert.deepEqual(
      engineApi().getDocumentState(harness.sessionID(id))?.acronyms,
      { [WHO]: "WHO" },
    );

    // And off again.
    harness.docPrefs = { ...DIALOG, [DOC_PREF]: "off" };
    await cleanly(id, async () => {
      await harness.exec("setDocPrefs", id);
      await harness.cite(id, [who2020]);
      await harness.exec("refresh", id);
    });
    assert.deepEqual(texts(id), [
      "(World Health Organization, 2020)",
      "(World Health Organization, 2020)",
      "(World Health Organization, 2021)",
      "(World Health Organization, 2020)",
    ]);
  });

  it("switches from delayed to automatic updates", async function () {
    const id = this.test!.fullTitle();
    await harness.createDocument(id, APA, { ...ON, ...DELAYED });
    await cleanly(id, async () => {
      await harness.cite(id, [who2020]);
      await harness.cite(id, [who2021], 0);
      harness.docPrefs = { ...DIALOG, delayCitationUpdates: false };
      await harness.exec("setDocPrefs", id);
    });
    assert.deepEqual(texts(id), [
      "(World Health Organization [WHO], 2021)",
      "(WHO, 2020)",
    ]);
  });
});
