import apa from "./apa.mjs";
import chicagoAuthorDate from "./chicago-author-date.mjs";

/**
 * Every style the plugin ships a variant for. Adding a style means adding
 * its spec here; the manifest lists them in this order.
 *
 * @type {import("../lib/patch.mjs").StyleSpec[]}
 */
export const SPECS = [apa, chicagoAuthorDate];
