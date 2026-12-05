import { assert } from "chai";
import {
  APA,
  bibliography,
  CHICAGO_AUTHOR_DATE,
  CHICAGO_NOTES,
  CHICAGO_SHORTENED_NOTES,
  cite,
  SURVEILLANCE_AND_SOCIETY,
  createItem,
  Manifest,
  organization,
  readManifest,
  variantEngine,
  WHO,
} from "./helpers";

/**
 * Golden checks for the generated style variants, read from the running
 * plugin exactly as the plugin will load them. The engine gets a minimal
 * abbreviation lookup here; the plugin's real one is tested separately.
 * The Chicago variants have their own file, chicago.test.ts.
 */

describe("style variants", function () {
  this.timeout(60000);

  let manifest: Manifest;
  let who2020: Zotero.Item;
  let who2021: Zotero.Item;
  let worldBank: Zotero.Item;

  before(async function () {
    await Zotero.Schema.schemaUpdatePromise;
    await Zotero.Styles.init();
    manifest = await readManifest();
    who2020 = await createItem(
      "report",
      "Variant report one",
      [organization(WHO)],
      "2020",
    );
    who2021 = await createItem(
      "report",
      "Variant report two",
      [organization(WHO)],
      "2021",
    );
    worldBank = await createItem(
      "report",
      "Variant bank report",
      [organization("World Bank")],
      "2014",
    );
  });

  it("lists every variant in the manifest", function () {
    assert.equal(manifest.introVariable, "zotacronym-intro");
    assert.deepEqual(manifest.variants, {
      [APA]: { file: "apa.csl", usesIntroducer: true },
      [CHICAGO_AUTHOR_DATE]: {
        file: "chicago-author-date.csl",
        usesIntroducer: false,
        bibliographyForm: "{short} ({long})",
        webpageKeyVariable: "container-title-short",
      },
      [CHICAGO_NOTES]: {
        file: "chicago-notes-bibliography.csl",
        usesIntroducer: true,
        introducerScope: "first-item",
      },
      [CHICAGO_SHORTENED_NOTES]: {
        file: "chicago-shortened-notes-bibliography.csl",
        usesIntroducer: true,
        introducerScope: "first-item",
      },
      [SURVEILLANCE_AND_SOCIETY]: {
        file: "surveillance-and-society-colon.csl",
        usesIntroducer: false,
        bibliographyForm: "{short} ({long})",
        webpageKeyVariable: "container-title-short",
      },
    });
  });

  it("APA introduces the acronym once, then uses it", async function () {
    const engine = await variantEngine(manifest, APA, [who2020.id]);
    assert.deepEqual(
      cite(engine, [who2020.id, who2020.id, who2021.id, worldBank.id]),
      [
        `(${WHO} [WHO], 2020)`,
        "(WHO, 2020)",
        "(WHO, 2021)",
        "(World Bank, 2014)",
      ],
    );
  });

  it("APA keeps the full name in the reference list", async function () {
    const engine = await variantEngine(manifest, APA, [who2020.id]);
    cite(engine, [who2020.id]);
    const entries = bibliography(engine);
    assert.match(entries[0], new RegExp(`^${WHO}\\. \\(2020\\)`));
  });
});
