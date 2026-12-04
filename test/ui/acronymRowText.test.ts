import { assert } from "chai";
import { formatAcronymRow, parseAcronymRow } from "../../src/ui/acronymRowText";

/** Text form of the item pane row. Pure functions, imported directly. */

const WHO = "World Health Organization";
const WB = "World Bank";

function parsed(text: string, organizations: string[]) {
  return [...parseAcronymRow(text, organizations)];
}

function parseError(text: string, organizations: string[]): string {
  try {
    parseAcronymRow(text, organizations);
  } catch (e) {
    return (e as Error).message;
  }
  return "";
}

describe("acronym row text", function () {
  it("shows just the acronym for one organization", function () {
    assert.equal(formatAcronymRow([WHO], new Map([[WHO, "WHO"]])), "WHO");
    assert.equal(formatAcronymRow([WHO], new Map()), "");
  });

  it("shows pairs, in creator order, for several organizations", function () {
    const acronyms = new Map([
      [WB, "WB"],
      [WHO, "WHO"],
      ["Not a creator", "NC"],
    ]);
    assert.equal(
      formatAcronymRow([WHO, WB], acronyms),
      `${WHO} = WHO; ${WB} = WB`,
    );
    assert.equal(
      formatAcronymRow([WHO, WB], new Map([[WB, "WB"]])),
      `${WB} = WB`,
    );
    assert.equal(formatAcronymRow([WHO, WB], new Map()), "");
  });

  it("reads a bare acronym for one organization", function () {
    assert.deepEqual(parsed("  WHO ", [WHO]), [[WHO, "WHO"]]);
    assert.deepEqual(parsed("", [WHO]), [[WHO, null]]);
    assert.deepEqual(parsed(`${WHO} = W.H.O.`, [WHO]), [[WHO, "W.H.O."]]);
  });

  it("reads pairs, and removes organizations left out", function () {
    assert.deepEqual(parsed(`${WB} = WB; ${WHO}=WHO;`, [WHO, WB]), [
      [WHO, "WHO"],
      [WB, "WB"],
    ]);
    assert.deepEqual(parsed(`${WB} = WB`, [WHO, WB]), [
      [WHO, null],
      [WB, "WB"],
    ]);
    assert.deepEqual(parsed("  ", [WHO, WB]), [
      [WHO, null],
      [WB, null],
    ]);
  });

  it("round-trips several organizations", function () {
    const organizations = [WHO, "Médecins Sans Frontières", WB];
    const acronyms = new Map([
      [WHO, "WHO"],
      ["Médecins Sans Frontières", "MSF"],
      [WB, "WB"],
    ]);
    const text = formatAcronymRow(organizations, acronyms);
    assert.deepEqual(parsed(text, organizations), [...acronyms]);
  });

  it("handles names that contain ';' or '='", function () {
    const odd = "Research; Development = Group";
    const organizations = [odd, WHO];
    const acronyms = new Map([
      [odd, "RDG"],
      [WHO, "WHO"],
    ]);
    const text = formatAcronymRow(organizations, acronyms);
    assert.deepEqual(parsed(text, organizations), [...acronyms]);
  });

  it("matches names ignoring case and extra spaces", function () {
    assert.deepEqual(parsed("world  health organization = WHO", [WHO, WB]), [
      [WHO, "WHO"],
      [WB, null],
    ]);
  });

  it("refuses text it cannot read unambiguously", function () {
    assert.match(parseError("WHO", [WHO, WB]), /several organizations/);
    assert.match(
      parseError(`Unknown Org = UO; ${WHO} = WHO`, [WHO, WB]),
      /Unknown Org is not an organization author/,
    );
    assert.match(parseError(`${WHO} = `, [WHO, WB]), /No acronym given/);
    assert.match(
      parseError(`${WHO} = WHO; ${WHO} = W`, [WHO, WB]),
      /more than once/,
    );
  });
});
