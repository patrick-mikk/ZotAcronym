import { assert } from "chai";
import { config } from "../../package.json";

/**
 * Self-contained helpers for the golden tests of the style variants. They
 * load a variant exactly as the plugin ships it and give the engine a
 * minimal acronym lookup, so the tests do not depend on the plugin's own
 * engine adapter.
 */

const Z = Zotero as any;

const BASE = `chrome://${config.addonRef}/content/styles/`;

export const APA = "http://www.zotero.org/styles/apa";
export const CHICAGO_AUTHOR_DATE =
  "http://www.zotero.org/styles/chicago-author-date";
export const CHICAGO_NOTES =
  "http://www.zotero.org/styles/chicago-notes-bibliography";
export const CHICAGO_SHORTENED_NOTES =
  "http://www.zotero.org/styles/chicago-shortened-notes-bibliography";
export const SURVEILLANCE_AND_SOCIETY =
  "http://www.zotero.org/styles/surveillance-and-society-colon";

export const WHO = "World Health Organization";
export const CDC = "Centers for Disease Control and Prevention";

/** Organizations the test engines know an acronym for. */
export const ACRONYMS = new Map([
  [WHO, "WHO"],
  [CDC, "CDC"],
]);

export interface Manifest {
  introVariable: string;
  variants: Record<
    string,
    {
      file: string;
      usesIntroducer: boolean;
      bibliographyForm?: string;
      webpageKeyVariable?: string;
    }
  >;
}

export async function read(file: string): Promise<string> {
  return await Zotero.File.getContentsFromURL(BASE + file);
}

export async function readManifest(): Promise<Manifest> {
  return JSON.parse(await read("variants.json"));
}

export const organization = (name: string, creatorType = "author") => ({
  name,
  creatorType,
});

export const person = (
  firstName: string,
  lastName: string,
  creatorType = "author",
) => ({ firstName, lastName, creatorType });

export async function createItem(
  type: string,
  title: string,
  creators: object[],
  date: string,
  fields: Record<string, string> = {},
) {
  const item = new Zotero.Item(type as any);
  item.setField("title", title);
  item.setField("date", date);
  for (const [field, value] of Object.entries(fields)) {
    item.setField(field as any, value);
  }
  item.setCreators(creators as any);
  await item.saveTx();
  return item;
}

/**
 * An engine for a variant that knows the acronyms in ACRONYMS and flags the
 * given items as introducers.
 */
export async function variantEngine(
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
    // The plugin's rule for webpageKeyVariable (see variantEngine.ts),
    // reduced to the cases these tests use: a webpage by one organization.
    const key = entry.webpageKeyVariable;
    if (
      key &&
      item.type === "webpage" &&
      !item.publisher &&
      ACRONYMS.has(item.author?.[0]?.literal)
    ) {
      delete item[key];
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

/**
 * Process citations in document order, one cluster per entry, and return
 * the final text of each. Earlier citations can change when later ones
 * arrive (year suffixes), so every update the engine reports is applied.
 * For note styles each citation sits in its own footnote.
 */
export function cite(
  engine: any,
  clusters: Array<number | number[]>,
  notes = false,
): string[] {
  const ids = clusters.flat();
  engine.updateItems([...new Set(ids)]);
  const pre: [string, number][] = [];
  const texts = new Map<string, string>();
  clusters.forEach((cluster, index) => {
    const citationID = `c${index}`;
    const noteIndex = notes ? index + 1 : 0;
    const [, results] = engine.processCitationCluster(
      {
        citationID,
        citationItems: [cluster].flat().map((id) => ({ id })),
        properties: { noteIndex },
      },
      pre,
      [],
    );
    for (const [, text, id] of results as [number, string, string][]) {
      texts.set(id, text);
    }
    pre.push([citationID, noteIndex]);
  });
  return pre.map(([citationID]) => texts.get(citationID) as string);
}

/** The bibliography entries, as plain text without surrounding space. */
export function bibliography(engine: any): string[] {
  const [, entries] = engine.makeBibliography();
  return (entries as string[]).map((entry) => entry.trim());
}
