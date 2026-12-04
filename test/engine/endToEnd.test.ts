import { assert } from "chai";
import { IntegrationHarness } from "../helpers/dummyDocument";
import { DOC_PREFS_URL, NODE_IDS } from "../../src/ui/docPrefsCheckbox";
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
  loggedErrors,
  organization,
  waitFor,
} from "../helpers/fixtures";

/**
 * The whole setting flow with nothing faked in between: Zotero's real
 * Document Preferences window, opened by Zotero's real
 * Session.setDocPrefs through the plugin's adapter, with the plugin's
 * checkbox injected by the running plugin. The test clicks the checkbox
 * and presses OK like a user would.
 */

const STANDARD = [
  "(World Health Organization, 2020)",
  "(World Health Organization, 2020)",
];
const ACRONYMS = ["(World Health Organization [WHO], 2020)", "(WHO, 2020)"];

describe("engine end to end through the real dialog", function () {
  this.timeout(120000);

  const harness = new IntegrationHarness();
  let who2020: Zotero.Item;

  before(async function () {
    await Zotero.Schema.schemaUpdatePromise;
    await Zotero.Styles.init();
    who2020 = await createItem(
      "report",
      "End to end report",
      [organization(WHO)],
      "2020",
      WHO_LINE,
    );
    harness.install();
  });

  after(function () {
    harness.realDocPrefsDialog = false;
    harness.uninstall();
  });

  afterEach(function () {
    harness.realDocPrefsDialog = false;
    const win = Z.Integration.currentWindow;
    if (win && !win.closed) {
      win.close();
    }
  });

  /**
   * Run Document Preferences with the real window, let `act` work on it,
   * and wait for the command to finish.
   */
  async function withRealDialog(
    id: string,
    act: (win: any, checkbox: any) => Promise<void> | void,
  ) {
    harness.realDocPrefsDialog = true;
    const command = harness.exec("setDocPrefs", id);
    const win = await waitFor(() => {
      const current = Z.Integration.currentWindow;
      return current &&
        !current.closed &&
        current.location.href === DOC_PREFS_URL &&
        current.document.readyState === "complete"
        ? current
        : null;
    }, "the Document Preferences window");
    await win.isLoadedPromise;
    const checkbox = await waitFor(
      () => win.document.getElementById(NODE_IDS.checkbox),
      "the acronym checkbox",
    );
    await waitFor(() => checkbox.label, "the checkbox label");
    await act(win, checkbox);
    await command;
    harness.realDocPrefsDialog = false;
  }

  const accept = (win: any) =>
    win.document.querySelector("dialog").acceptDialog();
  const cancel = (win: any) =>
    win.document.querySelector("dialog").cancelDialog();

  async function citeTwice(id: string, prefs: Record<string, string> = {}) {
    await harness.createDocument(id, APA, prefs);
    await harness.cite(id, [who2020]);
    await harness.cite(id, [who2020]);
  }

  it("turns acronyms on and off from the checkbox and saves the choice", async function () {
    const id = this.test!.fullTitle();
    await citeTwice(id);
    assert.deepEqual(harness.texts(id), STANDARD);

    const errors = await loggedErrors(async () => {
      for (const expected of ["on", "off", "on"]) {
        await withRealDialog(id, (win, checkbox) => {
          assert.equal(checkbox.checked, expected !== "on", "starts as before");
          assert.isFalse(checkbox.disabled);
          checkbox.click();
          accept(win);
        });
        assert.equal(harness.storedPrefs(id)[DOC_PREF], expected);
        assert.deepEqual(
          harness.texts(id),
          expected === "on" ? ACRONYMS : STANDARD,
          expected,
        );
        const state = engineApi().getDocumentState(harness.sessionID(id));
        if (expected === "on") {
          assert.deepEqual(state?.acronyms, { [WHO]: "WHO" });
        } else {
          assert.isUndefined(state);
        }
      }
    });
    assert.deepEqual(errors, []);
    assert.deepEqual(harness.alerts(id), []);
  });

  it("changes nothing when the dialog is cancelled", async function () {
    const id = this.test!.fullTitle();
    await citeTwice(id, ON);
    assert.deepEqual(harness.texts(id), ACRONYMS);
    await withRealDialog(id, (win, checkbox) => {
      assert.isTrue(checkbox.checked);
      checkbox.click();
      cancel(win);
    });
    assert.equal(harness.storedPrefs(id)[DOC_PREF], "on");
    assert.deepEqual(harness.texts(id), ACRONYMS);
    assert.deepEqual(harness.alerts(id), []);
  });

  it("keeps the choice through a style without a variant and back", async function () {
    const id = this.test!.fullTitle();
    await citeTwice(id, ON);
    await withRealDialog(id, async (win, checkbox) => {
      win.document.getElementById("style-configurator").style = NO_VARIANT;
      await waitFor(() => checkbox.disabled, "checkbox disabled");
      assert.isTrue(checkbox.checked);
      accept(win);
    });
    assert.equal(harness.storedPrefs(id)[DOC_PREF], "on");
    assert.notInclude(harness.texts(id).join(), "WHO");
    assert.isUndefined(engineApi().getDocumentState(harness.sessionID(id)));

    await withRealDialog(id, async (win, checkbox) => {
      win.document.getElementById("style-configurator").style = APA;
      await waitFor(() => !checkbox.disabled, "checkbox enabled");
      assert.isTrue(checkbox.checked);
      accept(win);
    });
    assert.deepEqual(harness.texts(id), ACRONYMS);
    assert.deepEqual(harness.alerts(id), []);
  });

  it("does not show the checkbox once the adapter is stopped", async function () {
    const id = this.test!.fullTitle();
    await citeTwice(id, ON);
    engineApi().testing.stop();
    try {
      harness.realDocPrefsDialog = true;
      const command = harness.exec("setDocPrefs", id);
      const win = await waitFor(() => {
        const current = Z.Integration.currentWindow;
        return current &&
          !current.closed &&
          current.location.href === DOC_PREFS_URL &&
          current.document.readyState === "complete"
          ? current
          : null;
      }, "the Document Preferences window");
      await win.isLoadedPromise;
      await Zotero.Promise.delay(1000);
      assert.isNull(win.document.getElementById(NODE_IDS.row));
      accept(win);
      await command;
    } finally {
      harness.realDocPrefsDialog = false;
      await engineApi().testing.start();
    }
    // Zotero copies unknown preferences forward.
    assert.equal(harness.storedPrefs(id)[DOC_PREF], "on");
    await harness.exec("refresh", id);
    assert.deepEqual(harness.texts(id), ACRONYMS);
  });
});
