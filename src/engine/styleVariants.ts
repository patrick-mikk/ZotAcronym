/**
 * Loads the generated style variants that ship with the plugin.
 *
 * `variants.json` lists, per upstream style ID, the variant file and the
 * forms the style file cannot express. Both the manifest and the variant
 * XML are read once from the plugin's chrome URL and cached. Variants are
 * never installed into the user's style list.
 *
 * A variant is chosen by style ID alone. If the user edited the installed
 * style without giving it a new ID, the variant (built from the official
 * style) is used instead while the setting is on, and the edits do not
 * show. That matches how Zotero itself treats a style under an official ID:
 * its automatic style updates replace such a style with the official one
 * whenever the official one is newer. No check of the installed file can
 * tell an edit apart from an official update, so none is made; the limit
 * is documented in docs/HARDENING_RESULTS.md.
 */

import { config } from "../../package.json";

import type { IntroducerScope } from "./firstMention";

export const STYLES_URL = `chrome://${config.addonRef}/content/styles/`;

interface ManifestEntry {
  file: string;
  usesIntroducer: boolean;
  introducerScope?: IntroducerScope;
  bibliographyForm?: string;
  webpageKeyVariable?: string;
}

interface Manifest {
  introVariable: string;
  variants: Record<string, ManifestEntry>;
}

/** Everything the engine needs to know about one variant. */
export interface Variant {
  /** The upstream style ID, which the variant keeps. */
  styleID: string;
  /** The item variable that marks introducers. */
  introVariable: string;
  /** Whether the style shows the long form at the first mention. */
  usesIntroducer: boolean;
  /** Which items of the introducing citation show the long form. */
  introducerScope: IntroducerScope;
  /**
   * The bibliography form for organizations with an acronym, with
   * `{short}` and `{long}` placeholders, if the style has one.
   */
  bibliographyForm?: string;
  /**
   * Left out of the engine's copy of a webpage without a publisher whose
   * author organization has an acronym, because bibliographyForm already
   * gives the key that upstream prints when it is present.
   */
  webpageKeyVariable?: string;
  /** The variant style XML. */
  xml: string;
}

let manifest: Manifest | undefined;
let manifestPromise: Promise<Manifest> | undefined;
const xmlPromises = new Map<string, Promise<string>>();

function validate(value: any): Manifest {
  if (
    typeof value?.introVariable !== "string" ||
    !value.introVariable ||
    typeof value.variants !== "object" ||
    !value.variants
  ) {
    throw new Error("variants.json is malformed");
  }
  for (const [styleID, entry] of Object.entries<any>(value.variants)) {
    if (
      typeof entry?.file !== "string" ||
      typeof entry.usesIntroducer !== "boolean" ||
      (entry.introducerScope !== undefined &&
        entry.introducerScope !== "citation" &&
        entry.introducerScope !== "first-item") ||
      (entry.bibliographyForm !== undefined &&
        typeof entry.bibliographyForm !== "string") ||
      (entry.webpageKeyVariable !== undefined &&
        typeof entry.webpageKeyVariable !== "string")
    ) {
      throw new Error(`variants.json entry for ${styleID} is malformed`);
    }
  }
  return value as Manifest;
}

/** Load the manifest, once. Rejects if it is missing or malformed. */
export function loadManifest(): Promise<Manifest> {
  if (!manifestPromise) {
    manifestPromise = Zotero.File.getContentsFromURLAsync(
      STYLES_URL + "variants.json",
    ).then((text) => {
      manifest = validate(JSON.parse(text));
      return manifest;
    });
    // Allow a retry after a failure.
    manifestPromise.catch(() => {
      manifestPromise = undefined;
    });
  }
  return manifestPromise;
}

/**
 * Whether a style has a variant. Answers false until the manifest has
 * loaded, which startEngine waits for.
 */
export function hasVariant(styleID: string | undefined | null): boolean {
  return !!styleID && !!manifest && Object.hasOwn(manifest.variants, styleID);
}

/** The variant for a style, or undefined for styles not in the manifest. */
export async function getVariant(
  styleID: string | undefined | null,
): Promise<Variant | undefined> {
  if (!styleID) {
    return undefined;
  }
  const loaded = await loadManifest();
  if (!Object.hasOwn(loaded.variants, styleID)) {
    return undefined;
  }
  const entry = loaded.variants[styleID];
  let xmlPromise = xmlPromises.get(entry.file);
  if (!xmlPromise) {
    xmlPromise = Zotero.File.getContentsFromURLAsync(STYLES_URL + entry.file);
    xmlPromises.set(entry.file, xmlPromise);
    xmlPromise.catch(() => xmlPromises.delete(entry.file));
  }
  return {
    styleID,
    introVariable: loaded.introVariable,
    usesIntroducer: entry.usesIntroducer,
    introducerScope: entry.introducerScope ?? "citation",
    bibliographyForm: entry.bibliographyForm,
    webpageKeyVariable: entry.webpageKeyVariable,
    xml: await xmlPromise,
  };
}

/** Forget everything loaded, so a reloaded plugin starts clean. */
export function clearVariantCache(): void {
  manifest = undefined;
  manifestPromise = undefined;
  xmlPromises.clear();
}
