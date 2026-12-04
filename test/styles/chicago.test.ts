import { assert } from "chai";
import {
  bibliography,
  CDC,
  CHICAGO_AUTHOR_DATE,
  CHICAGO_NOTES,
  CHICAGO_SHORTENED_NOTES,
  cite,
  createItem,
  Manifest,
  organization,
  person,
  readManifest,
  variantEngine,
  WHO,
} from "./helpers";

/**
 * Golden checks for the Chicago 18 variants: author-date, notes and
 * bibliography, and shortened notes and bibliography. Whole rendered
 * strings are compared, in plain text output.
 */

describe("Chicago 18 variants", function () {
  this.timeout(60000);

  let manifest: Manifest;
  let alpha: Zotero.Item;
  let beta: Zotero.Item;
  let bank: Zotero.Item;
  let joint: Zotero.Item;
  let mixed: Zotero.Item;
  let edited: Zotero.Item;
  let webpage: Zotero.Item;
  let webpageWithKey: Zotero.Item;
  let bankWebpage: Zotero.Item;

  before(async function () {
    await Zotero.Schema.schemaUpdatePromise;
    await Zotero.Styles.init();
    manifest = await readManifest();
    // Two works by one organization in one year, for year suffixes.
    alpha = await createItem(
      "report",
      "Report alpha",
      [organization(WHO)],
      "2020",
    );
    beta = await createItem(
      "report",
      "Report beta",
      [organization(WHO)],
      "2020",
    );
    // No acronym known for this organization.
    bank = await createItem(
      "report",
      "Bank report",
      [organization("World Bank")],
      "2014",
    );
    joint = await createItem(
      "report",
      "Joint report",
      [organization(CDC), organization(WHO)],
      "2018",
    );
    mixed = await createItem(
      "book",
      "Mixed book",
      [person("Jane", "Smith"), organization(WHO)],
      "2019",
    );
    // An organization as editor with no author: Chicago substitutes it.
    edited = await createItem(
      "book",
      "Edited volume",
      [organization(WHO, "editor")],
      "2017",
    );
    webpage = await createItem(
      "webpage",
      "Fact sheet",
      [organization(WHO)],
      "2022",
      { websiteTitle: WHO, url: "https://example.org/a" },
    );
    // Upstream Chicago author-date keys an abbreviated webpage author with
    // "(Container Title)" when the site has a short title, which Zotero
    // only takes from the Extra field for webpages.
    webpageWithKey = await createItem(
      "webpage",
      "Fact sheet two",
      [organization(WHO)],
      "2023",
      {
        websiteTitle: WHO,
        url: "https://example.org/b",
        extra: "Container Title Short: WHO",
      },
    );
    bankWebpage = await createItem(
      "webpage",
      "Bank page",
      [organization("World Bank")],
      "2022",
      {
        websiteTitle: "World Bank Open Data",
        url: "https://example.org/d",
        extra: "Container Title Short: WBOD",
      },
    );
  });

  describe("author-date", function () {
    it("uses the acronym in every citation and files the reference list under it", async function () {
      const engine = await variantEngine(manifest, CHICAGO_AUTHOR_DATE);
      assert.deepEqual(
        cite(engine, [
          alpha.id,
          alpha.id,
          beta.id,
          bank.id,
          joint.id,
          mixed.id,
          edited.id,
          [alpha.id, beta.id],
        ]),
        [
          "(WHO 2020a)",
          "(WHO 2020a)",
          "(WHO 2020b)",
          "(World Bank 2014)",
          "(CDC and WHO 2018)",
          "(Smith and WHO 2019)",
          "(WHO 2017)",
          "(WHO 2020a, 2020b)",
        ],
      );
      // "WHO" files before "World Bank"; upstream files the full name after it.
      assert.deepEqual(bibliography(engine), [
        `CDC (${CDC}) and WHO (${WHO}). 2018. Joint Report.`,
        `Smith, Jane and WHO (${WHO}). 2019. Mixed Book.`,
        `WHO (${WHO}), ed. 2017. Edited Volume.`,
        `WHO (${WHO}). 2020a. Report Alpha.`,
        `WHO (${WHO}). 2020b. Report Beta.`,
        "World Bank. 2014. Bank Report.",
      ]);
    });

    it("renders webpages by organizations", async function () {
      const engine = await variantEngine(manifest, CHICAGO_AUTHOR_DATE);
      assert.deepEqual(
        cite(engine, [webpage.id, webpageWithKey.id, bankWebpage.id]),
        ["(WHO 2022)", "(WHO 2023)", "(World Bank 2022)"],
      );
      assert.deepEqual(bibliography(engine), [
        `WHO (${WHO}). 2022. “Fact Sheet.” ${WHO}. https://example.org/a.`,
        // A short site title set in Extra would make upstream add its own
        // key; the plugin's key replaces it and the site name stays in the
        // source. See styles-src/specs/chicago-author-date.mjs.
        `WHO (${WHO}). 2023. “Fact Sheet Two.” ${WHO}. https://example.org/b.`,
        // Organizations without an acronym keep upstream's key.
        "World Bank (World Bank Open Data). 2022. “Bank Page.” https://example.org/d.",
      ]);
    });
  });

  /** Every case cited in order, one note each. */
  const noteSequence = () => [
    alpha.id, // introduces WHO: full note
    alpha.id, // same work again in the next note (ibid. position)
    beta.id, // first note for another WHO work
    alpha.id, // back to the first work (subsequent position)
    bank.id,
    bank.id,
    joint.id,
    joint.id,
    mixed.id,
    mixed.id,
    edited.id,
    edited.id,
    webpage.id,
  ];
  const noteIntroducers = () => [alpha.id, joint.id, mixed.id, edited.id];

  const notesBibliography = [
    `${CDC} and ${WHO}. Joint Report. 2018.`,
    `Smith, Jane and ${WHO}. Mixed Book. 2019.`,
    "World Bank. Bank Report. 2014.",
    `${WHO}, ed. Edited Volume. 2017.`,
    `${WHO}. “Fact Sheet.” ${WHO}, 2022. https://example.org/a.`,
    `${WHO}. Report Alpha. 2020.`,
    `${WHO}. Report Beta. 2020.`,
  ];

  /**
   * Zotero versions differ on the comma before "and" between an author and
   * an organization in unpatched bibliography entries, so it is ignored.
   */
  const withoutSerialComma = (entries: string[]) =>
    entries.map((entry) => entry.replace(/, and /g, " and "));

  function assertNotesBibliography(actual: string[]) {
    assert.deepEqual(
      withoutSerialComma(actual),
      notesBibliography,
      JSON.stringify(actual),
    );
  }

  describe("notes and bibliography", function () {
    it("spells the organization out in its first note and uses the acronym afterwards", async function () {
      const engine = await variantEngine(
        manifest,
        CHICAGO_NOTES,
        noteIntroducers(),
      );
      assert.deepEqual(cite(engine, noteSequence(), true), [
        `${WHO} (WHO), Report Alpha (2020).`,
        "WHO, Report Alpha.",
        "WHO, Report Beta (2020).",
        "WHO, Report Alpha.",
        "World Bank, Bank Report (2014).",
        "World Bank, Bank Report.",
        `${CDC} (CDC) and ${WHO} (WHO), Joint Report (2018).`,
        "CDC and WHO, Joint Report.",
        `Jane Smith and ${WHO} (WHO), Mixed Book (2019).`,
        "Smith and WHO, Mixed Book.",
        `${WHO} (WHO), ed., Edited Volume (2017).`,
        "WHO, Edited Volume.",
        `WHO, “Fact Sheet,” ${WHO}, 2022, https://example.org/a.`,
      ]);
    });

    it("keeps full names in the bibliography", async function () {
      const engine = await variantEngine(
        manifest,
        CHICAGO_NOTES,
        noteIntroducers(),
      );
      cite(engine, noteSequence(), true);
      assertNotesBibliography(bibliography(engine));
    });

    it("spells out every flagged work in the introducing note", async function () {
      // The plugin flags every work by the organization in the introducing
      // citation. In notes that repeats the long form within one note.
      const engine = await variantEngine(manifest, CHICAGO_NOTES, [
        alpha.id,
        beta.id,
      ]);
      assert.deepEqual(cite(engine, [[alpha.id, beta.id], beta.id], true), [
        `${WHO} (WHO), Report Alpha (2020); ${WHO} (WHO), Report Beta (2020).`,
        "WHO, Report Beta.",
      ]);
    });
  });

  describe("shortened notes and bibliography", function () {
    it("spells the organization out in its first note and uses the acronym afterwards", async function () {
      const engine = await variantEngine(
        manifest,
        CHICAGO_SHORTENED_NOTES,
        noteIntroducers(),
      );
      assert.deepEqual(cite(engine, noteSequence(), true), [
        `${WHO} (WHO), Report Alpha.`,
        "WHO, Report Alpha.",
        "WHO, Report Beta.",
        "WHO, Report Alpha.",
        "World Bank, Bank Report.",
        "World Bank, Bank Report.",
        `${CDC} (CDC) and ${WHO} (WHO), Joint Report.`,
        "CDC and WHO, Joint Report.",
        `Smith and ${WHO} (WHO), Mixed Book.`,
        "Smith and WHO, Mixed Book.",
        `${WHO} (WHO), Edited Volume.`,
        "WHO, Edited Volume.",
        "WHO, “Fact Sheet.”",
      ]);
    });

    it("keeps full names in the bibliography", async function () {
      const engine = await variantEngine(
        manifest,
        CHICAGO_SHORTENED_NOTES,
        noteIntroducers(),
      );
      cite(engine, noteSequence(), true);
      assertNotesBibliography(bibliography(engine));
    });
  });
});
