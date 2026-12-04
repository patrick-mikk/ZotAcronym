/**
 * Shared items and constants for the engine tests.
 */

import { config } from "../../package.json";

export const Z = Zotero as any;

export const APA = "http://www.zotero.org/styles/apa";
export const CHICAGO_AUTHOR_DATE =
  "http://www.zotero.org/styles/chicago-author-date";
/** A bundled style without a variant. */
export const NO_VARIANT =
  "http://www.zotero.org/styles/harvard-cite-them-right";

export const DOC_PREF = "zotAcronym";
export const ON = { [DOC_PREF]: "on" };
export const OFF = { [DOC_PREF]: "off" };

export const WHO = "World Health Organization";
export const CDC = "Centers for Disease Control and Prevention";
export const WHO_LINE = `Author Acronym: ${WHO} = WHO`;
export const CDC_LINE = `Author Acronym: ${CDC} = CDC`;

const DEFAULT_ENABLED = `${config.prefsPrefix}.defaultEnabled`;

/** The plugin's engine API, from the plugin instance Zotero runs. */
export function engineApi(): any {
  return Z[config.addonInstance].api.engine;
}

export function setDefaultEnabled(value: boolean | undefined) {
  if (value === undefined) {
    Zotero.Prefs.clear(DEFAULT_ENABLED, true);
  } else {
    Zotero.Prefs.set(DEFAULT_ENABLED, value, true);
  }
}

export const organization = (name: string, creatorType = "author") => ({
  name,
  creatorType,
});
export const person = (
  firstName: string,
  lastName: string,
  creatorType = "author",
) => ({
  firstName,
  lastName,
  creatorType,
});

export async function createItem(
  type: string,
  title: string,
  creators: object[],
  year: string,
  extra = "",
) {
  const item = new Zotero.Item(type as any);
  item.setField("title", title);
  item.setField("date", year);
  item.setCreators(creators as any);
  if (extra) {
    item.setField("extra", extra);
  }
  await item.saveTx();
  return item;
}

export async function setExtra(item: Zotero.Item, extra: string) {
  item.setField("extra", extra);
  await item.saveTx();
}

/** Bibliography entries, one per line, trimmed. */
export function entries(bibliography: string): string[] {
  return bibliography
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}
