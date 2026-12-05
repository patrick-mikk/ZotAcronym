import { assert } from "chai";
import {
  bibliography,
  CDC,
  createItem,
  Manifest,
  organization,
  readManifest,
  SURVEILLANCE_AND_SOCIETY,
  variantEngine,
  WHO,
} from "./helpers";

/**
 * Golden checks for the Surveillance & Society variant: Chicago author-date
 * with a colon before page numbers. Acronyms behave as in Chicago
 * author-date.
 */

/** Cite each entry in order, with an optional page locator. */
function citeWithPages(
  engine: any,
  entries: Array<{ id: number; page?: string }>,
): string[] {
  engine.updateItems([...new Set(entries.map((entry) => entry.id))]);
  const pre: [string, number][] = [];
  const texts = new Map<string, string>();
  entries.forEach((entry, index) => {
    const citationID = `c${index}`;
    const [, results] = engine.processCitationCluster(
      {
        citationID,
        citationItems: [
          entry.page
            ? { id: entry.id, locator: entry.page, label: "page" }
            : { id: entry.id },
        ],
        properties: { noteIndex: 0 },
      },
      pre,
      [],
    );
    for (const [, text, id] of results as [number, string, string][]) {
      texts.set(id, text);
    }
    pre.push([citationID, 0]);
  });
  return pre.map(([citationID]) => texts.get(citationID) as string);
}

describe("Surveillance & Society variant", function () {
  this.timeout(60000);

  let manifest: Manifest;
  let report: Zotero.Item;
  let bank: Zotero.Item;
  let joint: Zotero.Item;

  before(async function () {
    await Zotero.Schema.schemaUpdatePromise;
    await Zotero.Styles.init();
    manifest = await readManifest();
    report = await createItem(
      "report",
      "Surveillance report",
      [organization(WHO)],
      "2020",
    );
    bank = await createItem(
      "report",
      "Surveillance bank report",
      [organization("World Bank")],
      "2014",
    );
    joint = await createItem(
      "report",
      "Surveillance joint report",
      [organization(CDC), organization(WHO)],
      "2018",
    );
  });

  it("uses the acronym in every citation, with a colon before pages", async function () {
    const engine = await variantEngine(manifest, SURVEILLANCE_AND_SOCIETY);
    assert.deepEqual(
      citeWithPages(engine, [
        { id: report.id },
        { id: report.id, page: "200" },
        { id: bank.id, page: "12" },
        { id: joint.id },
      ]),
      [
        "(WHO 2020)",
        "(WHO 2020: 200)",
        "(World Bank 2014: 12)",
        "(CDC and WHO 2018)",
      ],
    );
  });

  it("files the reference list under the acronym", async function () {
    const engine = await variantEngine(manifest, SURVEILLANCE_AND_SOCIETY);
    citeWithPages(engine, [
      { id: report.id },
      { id: bank.id },
      { id: joint.id },
    ]);
    assert.deepEqual(bibliography(engine), [
      `CDC (${CDC}) and WHO (${WHO}). 2018. Surveillance Joint Report.`,
      `WHO (${WHO}). 2020. Surveillance Report.`,
      "World Bank. 2014. Surveillance Bank Report.",
    ]);
  });

  it("prints the full name when no acronym is known", async function () {
    const engine = await variantEngine(manifest, SURVEILLANCE_AND_SOCIETY);
    // No acronym lookups at all: the organization prints as upstream does.
    engine.sys.getAbbreviation = () => undefined;
    assert.deepEqual(citeWithPages(engine, [{ id: report.id, page: "5" }]), [
      `(${WHO} 2020: 5)`,
    ]);
    assert.deepEqual(bibliography(engine), [
      `${WHO}. 2020. Surveillance Report.`,
    ]);
  });
});
