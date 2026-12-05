import apa from "./apa.mjs";
import chicagoAuthorDate from "./chicago-author-date.mjs";
import chicagoNotesBibliography from "./chicago-notes-bibliography.mjs";
import chicagoShortenedNotesBibliography from "./chicago-shortened-notes-bibliography.mjs";
import surveillanceAndSocietyColon from "./surveillance-and-society-colon.mjs";

/**
 * Every style the plugin ships a variant for. Adding a style means adding
 * its spec here; the manifest lists them in this order.
 *
 * @type {import("../lib/patch.mjs").StyleSpec[]}
 */
export const SPECS = [
  apa,
  chicagoAuthorDate,
  chicagoNotesBibliography,
  chicagoShortenedNotesBibliography,
  surveillanceAndSocietyColon,
];
