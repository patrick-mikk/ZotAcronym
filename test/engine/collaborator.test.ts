import { assert } from "chai";
import { IntegrationHarness } from "../helpers/dummyDocument";
import {
  APA,
  CDC,
  CDC_LINE,
  CHICAGO_AUTHOR_DATE,
  DOC_PREF,
  ON,
  WHO,
  WHO_LINE,
  Z,
  createItem,
  engineApi,
  loggedErrors,
  organization,
} from "../helpers/fixtures";

/**
 * A collaborator without the plugin works on a document written with the
 * setting on. Stopping the adapter is what Zotero without the plugin
 * amounts to: Zotero's own functions are back in place.
 */

describe("engine with a collaborator who lacks the plugin", function () {
  this.timeout(120000);

  const harness = new IntegrationHarness();
  let who2020: Zotero.Item;
  let who2021: Zotero.Item;
  let joint: Zotero.Item;

  before(async function () {
    await Zotero.Schema.schemaUpdatePromise;
    await Zotero.Styles.init();
    who2020 = await createItem(
      "report",
      "Collaborator report",
      [organization(WHO)],
      "2020",
      WHO_LINE,
    );
    who2021 = await createItem(
      "report",
      "Collaborator report two",
      [organization(WHO)],
      "2021",
      WHO_LINE,
    );
    joint = await createItem(
      "report",
      "Collaborator joint report",
      [organization(CDC), organization(WHO)],
      "2018",
      `${WHO_LINE}\n${CDC_LINE}`,
    );
    harness.install();
  });

  after(async function () {
    if (!engineApi().installed) {
      await engineApi().testing.start();
    }
    harness.uninstall();
  });

  /** Rewrite a document's data in Zotero's older JSON format. */
  function useJsonFormat(id: string) {
    const { doc } = harness.applications[id];
    const data = new Z.Integration.DocumentData(doc.data);
    data.dataVersion = 4;
    doc.data = data.serialize();
    assert.isTrue(doc.data.startsWith("{"));
  }

  const formats = [
    ["XML", false],
    ["JSON", true],
  ] as const;

  for (const [format, json] of formats) {
    for (const [styleName, styleID, withPlugin, withoutPlugin] of [
      [
        "APA",
        APA,
        [
          "(World Health Organization [WHO], 2020)",
          "(WHO, 2021)",
          // Known limit: an item is introduced as a whole.
          "(Centers for Disease Control and Prevention [CDC] & World Health Organization [WHO], 2018)",
        ],
        [
          "(World Health Organization, 2020)",
          "(World Health Organization, 2021)",
          "(Centers for Disease Control and Prevention & World Health Organization, 2018)",
        ],
      ],
      [
        "Chicago author-date",
        CHICAGO_AUTHOR_DATE,
        ["(WHO 2020)", "(WHO 2021)", "(CDC and WHO 2018)"],
        [
          "(World Health Organization 2020)",
          "(World Health Organization 2021)",
          "(Centers for Disease Control and Prevention and World Health Organization 2018)",
        ],
      ],
    ] as const) {
      it(`renders stock output, keeps the setting and comes back (${styleName}, ${format})`, async function () {
        const id = this.test!.fullTitle();
        await harness.createDocument(id, styleID, ON);
        if (json) {
          useJsonFormat(id);
        }
        await harness.cite(id, [who2020]);
        await harness.cite(id, [who2021]);
        await harness.cite(id, [joint]);
        await harness.exec("addEditBibliography", id);
        const texts = () => harness.texts(id).slice(0, 3);
        assert.deepEqual(texts(), withPlugin);
        const pluginCodes = harness.applications[id].doc.fields.map(
          (field) => field.code,
        );

        engineApi().testing.stop();
        try {
          const errors = await loggedErrors(async () => {
            await harness.exec("refresh", id);
            assert.deepEqual(texts(), withoutPlugin, "after a refresh");
            // The collaborator cites and opens Document Preferences, which
            // without the plugin has no acronym option.
            await harness.cite(id, [who2020]);
            harness.docPrefs = {
              style: styleID,
              locale: "en-US",
              fieldType: "Field",
              automaticJournalAbbreviations: false,
              useEndnotes: 0,
            };
            await harness.exec("setDocPrefs", id);
          });
          assert.deepEqual(errors, []);
          assert.deepEqual(harness.alerts(id), []);
          assert.notInclude(harness.texts(id).join("\n"), "WHO");
          assert.equal(harness.storedPrefs(id)[DOC_PREF], "on");
          assert.equal(harness.applications[id].doc.data.startsWith("{"), json);
          // The citations written by the plugin keep their item data.
          for (const code of pluginCodes.slice(0, 3)) {
            assert.include(code, "Author Acronym:");
          }
        } finally {
          await engineApi().testing.start();
        }

        await harness.exec("refresh", id);
        assert.deepEqual(texts(), withPlugin, "with the plugin again");
        // The citation the collaborator added is a later WHO citation.
        assert.equal(
          harness.texts(id)[4],
          styleID === APA ? "(WHO, 2020)" : "(WHO 2020)",
        );
        assert.equal(harness.storedPrefs(id)[DOC_PREF], "on");
        assert.deepEqual(harness.alerts(id), []);
      });
    }
  }
});
