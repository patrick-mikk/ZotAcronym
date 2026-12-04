import { assert } from "chai";
import { config } from "../../package.json";

/**
 * Golden checks for the generated style variants, read from the running
 * plugin exactly as the plugin will load them. The engine gets a minimal
 * abbreviation lookup here; the plugin's real one is tested separately.
 */

const Z = Zotero as any;

const BASE = `chrome://${config.addonRef}/content/styles/`;
const APA = "http://www.zotero.org/styles/apa";
const CHICAGO_AUTHOR_DATE = "http://www.zotero.org/styles/chicago-author-date";

const WHO = "World Health Organization";
const ACRONYMS = new Map([[WHO, "WHO"]]);

interface Manifest {
  introVariable: string;
  variants: Record<
    string,
    { file: string; usesIntroducer: boolean; bibliographyForm?: string }
  >;
}

async function read(file: string): Promise<string> {
  return await Zotero.File.getContentsFromURL(BASE + file);
}

async function createItem(title: string, author: string, year: string) {
  const item = new Zotero.Item("report");
  item.setField("title", title);
  item.setField("date", year);
  item.setCreators([{ name: author, creatorType: "author" } as any]);
  await item.saveTx();
  return item;
}

/**
 * An engine for a variant that knows the acronyms in ACRONYMS and flags the
 * given items as introducers.
 */
async function variantEngine(
  manifest: Manifest,
  styleID: string,
  introducers: number[] = [],
) {
  const entry = manifest.variants[styleID];
  const style = new Z.Style(await read(entry.file));
  assert.equal(style.styleID, styleID, "variant keeps the upstream style ID");
  const engine = style.getCiteProc("en-US", "text");

  const retrieveItem = engine.retrieveItem;
  engine.retrieveItem = function (id: number) {
    const item = retrieveItem.call(this, id);
    if (introducers.includes(Number(id))) {
      item[manifest.introVariable] = "1";
    }
    return item;
  };

  engine.sys.getAbbreviation = function (
    _listName: string,
    abbreviations: any,
    jurisdiction: string,
    category: string,
    key: string,
  ) {
    const acronym = ACRONYMS.get(key);
    let value: string | undefined;
    if (acronym && category === "institution-part") {
      value = acronym;
    } else if (acronym && category === "institution-entire") {
      value = entry.bibliographyForm
        ?.replace("{short}", acronym)
        .replace("{long}", key);
    }
    if (value === undefined) {
      return undefined;
    }
    if (!abbreviations[jurisdiction]) {
      abbreviations[jurisdiction] = new Z.CiteProc.CSL.AbbreviationSegments();
    }
    abbreviations[jurisdiction][category][key] = value;
    return jurisdiction;
  };
  return engine;
}

/** Cite items in order, one citation each, and return the citation texts. */
function citeInOrder(engine: any, itemIDs: number[]): string[] {
  engine.updateItems(itemIDs);
  const pre: [string, number][] = [];
  const texts: string[] = [];
  for (const id of itemIDs) {
    const citationID = `c${pre.length}`;
    const [, results] = engine.processCitationCluster(
      { citationID, citationItems: [{ id }], properties: { noteIndex: 0 } },
      pre,
      [],
    );
    texts.push(
      results.find((result: any[]) => result[2] === citationID)[1] as string,
    );
    pre.push([citationID, 0]);
  }
  return texts;
}

describe("style variants", function () {
  this.timeout(60000);

  let manifest: Manifest;
  let who2020: Zotero.Item;
  let who2021: Zotero.Item;
  let worldBank: Zotero.Item;

  before(async function () {
    await Zotero.Schema.schemaUpdatePromise;
    await Zotero.Styles.init();
    manifest = JSON.parse(await read("variants.json"));
    who2020 = await createItem("Variant report one", WHO, "2020");
    who2021 = await createItem("Variant report two", WHO, "2021");
    worldBank = await createItem("Variant bank report", "World Bank", "2014");
  });

  it("lists APA and Chicago author-date in the manifest", function () {
    assert.equal(manifest.introVariable, "zotacronym-intro");
    assert.sameMembers(Object.keys(manifest.variants), [
      APA,
      CHICAGO_AUTHOR_DATE,
    ]);
  });

  it("APA introduces the acronym once, then uses it", async function () {
    const engine = await variantEngine(manifest, APA, [who2020.id]);
    assert.deepEqual(
      citeInOrder(engine, [who2020.id, who2020.id, who2021.id, worldBank.id]),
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
    citeInOrder(engine, [who2020.id]);
    const [, entries] = engine.makeBibliography();
    assert.match(entries[0], new RegExp(`^${WHO}\\. \\(2020\\)`));
  });

  it("Chicago author-date uses the acronym in citations and leads the reference with it", async function () {
    const engine = await variantEngine(manifest, CHICAGO_AUTHOR_DATE);
    assert.deepEqual(
      citeInOrder(engine, [who2020.id, who2020.id, worldBank.id]),
      ["(WHO 2020)", "(WHO 2020)", "(World Bank 2014)"],
    );
    const [, entries] = engine.makeBibliography();
    assert.lengthOf(entries, 2);
    assert.match(
      entries.join(""),
      new RegExp(`^WHO \\(${WHO}\\)\\. 2020\\.`, "m"),
    );
    assert.match(entries.join(""), /^World Bank\. 2014\./m);
  });
});
