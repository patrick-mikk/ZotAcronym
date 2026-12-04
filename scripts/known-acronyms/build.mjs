/**
 * Regenerates addon/content/data/known-acronyms.json, the built-in table
 * of organizations and their usual acronyms, from Wikidata plus the
 * hand-curated overrides.json next to this script. Needs network access.
 * The plugin build never runs this; the generated file is committed.
 *
 *   npm run known-acronyms:update
 *   node scripts/known-acronyms/build.mjs [--min-sitelinks N] [--cache DIR]
 *     [--report FILE]
 *
 * --cache keeps the raw query responses in DIR and reuses them on the next
 * run, which is handy while tuning the filters. --report writes the items
 * that were left out, with the reason, and the ambiguous names to FILE. Behind an HTTPS proxy, set
 * NODE_USE_ENV_PROXY=1 so Node's fetch uses it.
 *
 * Wikidata data is CC0. The responses are treated as untrusted data: they
 * are only ever parsed as JSON.
 *
 * Needs Node 22.18 or later, which runs the shared TypeScript module
 * src/data/knownAcronymsCore.ts directly.
 */

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  applyOverrides,
  buildIndex,
  normalizeName,
  pickNames,
  pickShortName,
} from "../../src/data/knownAcronymsCore.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..");
const OUTPUT = join(ROOT, "addon", "content", "data", "known-acronyms.json");
const OVERRIDES = join(HERE, "overrides.json");

/**
 * The Wikidata Query Service endpoint. The default is the new service.
 * Set WIKIDATA_SPARQL_URL to use another, for example the older
 * https://query.wikidata.org/sparql if the new one is down. There is no
 * automatic fallback, so that one run never mixes the two services'
 * snapshots. The endpoint used is recorded in the file's header.
 */
const ENDPOINT =
  process.env.WIKIDATA_SPARQL_URL || "https://query-next.wikidata.org/sparql";
if (!/^https:\/\/[^\s]+$/.test(ENDPOINT)) {
  throw new Error("WIKIDATA_SPARQL_URL must be an https URL");
}
const USER_AGENT =
  "ZotAcronym-build/0.1 (https://github.com/patrick-mikk/ZotAcronym)";

/**
 * Minimum number of Wikipedia and sister project articles an organization
 * needs. It keeps the table to organizations notable enough to be cited
 * often, and keeps the file small.
 */
const DEFAULT_MIN_SITELINKS = 1;

/**
 * Classes whose instances (including instances of their subclasses) are
 * collected. Each is queried on its own to stay within the endpoint's time
 * limit. Overlaps are merged by item ID.
 */
const CLASSES = [
  // International and intergovernmental bodies, the UN and the EU
  ["Q245065", "intergovernmental organization"],
  ["Q484652", "international organization"],
  ["Q15820303", "international organization (intergovernmental or NGO)"],
  ["Q1194093", "international non-governmental organization"],
  ["Q15925165", "specialized agency of the United Nations"],
  ["Q15899789", "principal organ of the United Nations"],
  ["Q748720", "institutions of the European Union"],
  ["Q4936585", "body of the European Union"],
  ["Q392918", "agency of the European Union"],
  ["Q112827555", "decentralised agency of the European Union"],
  ["Q131376155", "Directorate-General of the European Commission"],
  ["Q139312011", "United Nations programmes and funds"],
  ["Q15285626", "organization established by the United Nations"],
  ["Q4120211", "regional organization"],
  ["Q1345691", "international financial institution"],
  ["Q5266746", "development bank"],
  // Governments
  ["Q327333", "government agency"],
  ["Q192350", "ministry"],
  ["Q8319265", "government department"],
  ["Q2500378", "department of the United Kingdom Government"],
  ["Q910252", "United States federal executive department"],
  ["Q20857065", "United States federal agency"],
  ["Q1752939", "independent agency of the United States government"],
  ["Q3343298", "non-departmental public body (UK)"],
  ["Q108838180", "executive agency"],
  ["Q1639780", "regulatory agency"],
  ["Q66344", "central bank"],
  ["Q480242", "statistical service"],
  ["Q1519799", "ministry of health"],
  ["Q6979657", "national public health institute"],
  ["Q10498148", "research council"],
  // Non-governmental and nonprofit organizations
  ["Q79913", "non-governmental organization"],
  ["Q163740", "nonprofit organization"],
  ["Q708676", "charitable organization"],
  ["Q157031", "foundation"],
  ["Q431603", "advocacy group"],
  ["Q1785733", "environmental organization"],
  // Professions, science and standards
  ["Q829080", "professional association"],
  ["Q955824", "learned society"],
  ["Q748019", "scientific society"],
  ["Q10729872", "medical association"],
  ["Q4287745", "medical organization"],
  ["Q1966910", "national academy"],
  ["Q1328899", "standards organization"],
  ["Q87415039", "accrediting body"],
  ["Q1110684", "regulatory college"],
  ["Q31855", "research institute"],
  ["Q155271", "think tank"],
  ["Q16519632", "scientific organization"],
];

/**
 * Kinds of organization left out even when they also belong to one of the
 * classes above: they come in through a broad parent class, are rarely
 * cited as authors by acronym, and their short names are often nicknames
 * or codes. These are matched through subclasses too.
 */
const EXCLUDED_KINDS = [
  "Q38723", // higher education institution
  "Q3918", // university
  "Q3914", // school
  "Q7278", // political party
  "Q4438121", // sports organization
  "Q847017", // sports club
  "Q33506", // museum
  "Q16917", // hospital
  "Q7075", // library
  "Q176799", // military unit
  "Q17149090", // armed organization
  "Q1616075", // television station
  "Q15265344", // broadcaster
  "Q11032", // newspaper
  "Q1002697", // periodical literature
  "Q46970", // airline
  "Q1248784", // airport
];

/**
 * Direct classes that leave an item out. These are only checked directly,
 * because their subclasses take in many good entries. Business and company
 * are not on the list: Wikidata gives them to many nonprofits and
 * standards bodies too.
 */
const EXCLUDED_DIRECT_TYPES = new Set([
  "Q7210356", // political organization
  "Q1530022", // religious organization
  "Q13226383", // facility
  "Q4167836", // Wikimedia category
]);

function parseArgs(argv) {
  const options = {
    minSitelinks: DEFAULT_MIN_SITELINKS,
    cache: undefined,
    report: undefined,
  };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--min-sitelinks") {
      options.minSitelinks = Number(argv[++i]);
      if (!Number.isInteger(options.minSitelinks) || options.minSitelinks < 0) {
        throw new Error("--min-sitelinks needs a whole number");
      }
    } else if (argv[i] === "--cache") {
      options.cache = argv[++i];
    } else if (argv[i] === "--report") {
      options.report = argv[++i];
    } else {
      throw new Error(`Unknown option ${argv[i]}`);
    }
  }
  return options;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Run one SPARQL query and return its bindings. Requests are sequential,
 * with a pause between them, and are retried with backoff on 429 and 5xx,
 * honouring Retry-After.
 */
async function sparql(query, cache) {
  const key = createHash("sha256")
    .update(`${ENDPOINT}\n${query}`)
    .digest("hex")
    .slice(0, 16);
  const cacheFile = cache && join(cache, `${key}.json`);
  if (cacheFile && existsSync(cacheFile)) {
    return JSON.parse(readFileSync(cacheFile, "utf8")).results.bindings;
  }
  let delay = 5000;
  for (let attempt = 1; ; attempt++) {
    await sleep(1000);
    let response;
    try {
      response = await fetch(ENDPOINT, {
        method: "POST",
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "application/sparql-results+json",
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({ query }).toString(),
      });
    } catch (error) {
      response = { ok: false, status: 0, statusText: String(error) };
    }
    if (response.ok) {
      const text = await response.text();
      const parsed = JSON.parse(text);
      if (!Array.isArray(parsed?.results?.bindings)) {
        throw new Error("Unexpected SPARQL response");
      }
      if (cacheFile) {
        writeFileSync(cacheFile, text);
      }
      return parsed.results.bindings;
    }
    const retriable =
      response.status === 0 ||
      response.status === 429 ||
      response.status >= 500;
    if (!retriable || attempt >= 6) {
      throw new Error(
        `SPARQL request failed: ${response.status} ${response.statusText}`,
      );
    }
    const retryAfter = Number(response.headers?.get?.("retry-after"));
    const wait =
      Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : delay;
    console.warn(
      `  ${response.status}, retrying in ${Math.round(wait / 1000)} s`,
    );
    await sleep(wait);
    delay *= 2;
  }
}

const entityId = (uri) => {
  const id = uri.replace("http://www.wikidata.org/entity/", "");
  if (!/^Q\d+$/.test(id)) {
    throw new Error(`Unexpected entity ${uri}`);
  }
  return id;
};

/** Organizations of one class with an English or multilingual short name. */
function classQuery(classId, minSitelinks) {
  return `SELECT ?item ?sitelinks ?short ?label ?mulLabel ?dissolved WHERE {
  ?item wdt:P31/wdt:P279* wd:${classId} .
  ?item wikibase:sitelinks ?sitelinks .
  FILTER(?sitelinks >= ${minSitelinks})
  ?item wdt:P1813 ?short .
  FILTER(STRSTARTS(LANG(?short), "en") || LANG(?short) = "mul")
  OPTIONAL { ?item rdfs:label ?label FILTER(LANG(?label) = "en") }
  OPTIONAL { ?item rdfs:label ?mulLabel FILTER(LANG(?mulLabel) = "mul") }
  BIND(EXISTS { ?item wdt:P576 ?end } AS ?dissolved)
}`;
}

/** Which of a batch of items belong to an excluded kind. */
function excludedQuery(ids) {
  return `SELECT DISTINCT ?item WHERE {
  VALUES ?item { ${ids.map((id) => `wd:${id}`).join(" ")} }
  VALUES ?kind { ${EXCLUDED_KINDS.map((id) => `wd:${id}`).join(" ")} }
  ?item wdt:P31/wdt:P279* ?kind .
}`;
}

/**
 * English aliases of a batch of items. Aliases and classes are asked for
 * in separate queries: combined with UNION they time out on
 * query-next.wikidata.org.
 */
function aliasQuery(ids) {
  return `SELECT ?item ?alias WHERE {
  VALUES ?item { ${ids.map((id) => `wd:${id}`).join(" ")} }
  ?item skos:altLabel ?alias .
  FILTER(STRSTARTS(LANG(?alias), "en") || LANG(?alias) = "mul")
}`;
}

/** Direct classes of a batch of items. */
function typeQuery(ids) {
  return `SELECT ?item ?type WHERE {
  VALUES ?item { ${ids.map((id) => `wd:${id}`).join(" ")} }
  ?item wdt:P31 ?type .
}`;
}

function compare(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.cache) {
    mkdirSync(options.cache, { recursive: true });
  }

  /** @type {Map<string, {sitelinks: number, shorts: Set<string>, label?: string, dissolved: boolean}>} */
  const items = new Map();
  for (const [classId, className] of CLASSES) {
    const rows = await sparql(
      classQuery(classId, options.minSitelinks),
      options.cache,
    );
    const before = items.size;
    for (const row of rows) {
      const id = entityId(row.item.value);
      let item = items.get(id);
      if (!item) {
        item = {
          sitelinks: Number(row.sitelinks.value),
          shorts: new Set(),
          dissolved: false,
        };
        items.set(id, item);
      }
      item.shorts.add(row.short.value);
      item.label ??= row.label?.value ?? row.mulLabel?.value;
      item.dissolved ||= row.dissolved?.value === "true";
    }
    console.log(
      `${classId} ${className}: ${rows.length} rows, ${items.size - before} new items`,
    );
  }

  const aliases = new Map();
  const types = new Map();
  const ids = [...items.keys()].sort(compare);
  for (let i = 0; i < ids.length; i += 250) {
    const batch = ids.slice(i, i + 250);
    const rows = [
      ...(await sparql(aliasQuery(batch), options.cache)),
      ...(await sparql(typeQuery(batch), options.cache)),
    ];
    for (const row of rows) {
      const id = entityId(row.item.value);
      if (row.alias) {
        aliases.set(id, [...(aliases.get(id) ?? []), row.alias.value]);
      }
      // An "unknown value" class is a blank node, not an item.
      if (row.type?.value.startsWith("http://www.wikidata.org/entity/Q")) {
        types.set(id, [...(types.get(id) ?? []), entityId(row.type.value)]);
      }
    }
  }

  const excluded = new Set();
  for (let i = 0; i < ids.length; i += 250) {
    const rows = await sparql(
      excludedQuery(ids.slice(i, i + 250)),
      options.cache,
    );
    for (const row of rows) {
      excluded.add(entityId(row.item.value));
    }
  }

  const stats = {
    noLabel: 0,
    noAcronym: 0,
    noName: 0,
    excludedType: 0,
    dissolved: 0,
  };
  const entries = [];
  const dropped = [];
  for (const id of ids) {
    const item = items.get(id);
    if (!item.label) {
      stats.noLabel++;
      dropped.push([
        "noLabel",
        id,
        item.label ?? "",
        [...item.shorts].join(" "),
      ]);
      continue;
    }
    if (
      excluded.has(id) ||
      (types.get(id) ?? []).some((type) => EXCLUDED_DIRECT_TYPES.has(type))
    ) {
      stats.excludedType++;
      dropped.push([
        "excludedType",
        id,
        item.label ?? "",
        [...item.shorts].join(" "),
      ]);
      continue;
    }
    // Dissolved organizations are kept: older reports by them are still
    // cited under their names. A name a successor reuses with another
    // acronym is caught as ambiguous below.
    const acronym = pickShortName([...item.shorts], item.label);
    if (!acronym) {
      stats.noAcronym++;
      dropped.push([
        "noAcronym",
        id,
        item.label ?? "",
        [...item.shorts].join(" "),
      ]);
      continue;
    }
    const names = pickNames(item.label, aliases.get(id) ?? [], acronym);
    if (!names.length) {
      stats.noName++;
      dropped.push([
        "noName",
        id,
        item.label ?? "",
        [...item.shorts].join(" "),
      ]);
      continue;
    }
    if (item.dissolved) {
      stats.dissolved++;
    }
    entries.push({ id, acronym, names });
  }

  const overrides = JSON.parse(readFileSync(OVERRIDES, "utf8"));
  const known = new Set(entries.map((entry) => entry.id));
  for (const id of [
    ...(overrides.entries ?? []).map((entry) => entry.id),
    ...(overrides.remove ?? []),
  ]) {
    if (id && !known.has(id)) {
      console.log(
        `Override ${id} is not among the Wikidata entries, so it is added as is`,
      );
    }
  }
  const merged = applyOverrides(entries, overrides);
  const { ambiguous } = buildIndex(merged);

  // Drop the ambiguous names from the file, then any entry left nameless.
  const rows = [];
  let names = 0;
  for (const entry of merged) {
    const kept = entry.names.filter(
      (name) => !ambiguous.has(normalizeName(name)),
    );
    if (kept.length) {
      rows.push([entry.id ?? "", entry.acronym, ...kept]);
      names += kept.length;
    }
  }
  rows.sort(
    (a, b) =>
      compare(a[2].toLowerCase(), b[2].toLowerCase()) || compare(a[0], b[0]),
  );

  const file = {
    header: {
      source:
        "Wikidata (https://www.wikidata.org), CC0 1.0, with hand-curated overrides",
      license: "CC0-1.0",
      endpoint: ENDPOINT,
      queried: new Date().toISOString().slice(0, 10),
      entries: rows.length,
      names,
      ambiguousNamesDropped: ambiguous.size,
      minSitelinks: options.minSitelinks,
      generator: "scripts/known-acronyms/build.mjs",
    },
    entries: rows,
  };
  mkdirSync(dirname(OUTPUT), { recursive: true });
  const text =
    "{\n" +
    `  "header": ${JSON.stringify(file.header)},\n` +
    `  "entries": [\n${rows.map((row) => `    ${JSON.stringify(row)}`).join(",\n")}\n  ]\n}\n`;
  writeFileSync(OUTPUT, text);

  if (options.report) {
    writeFileSync(
      options.report,
      JSON.stringify({ dropped, ambiguous: [...ambiguous].sort() }, null, 1),
    );
  }
  console.log(
    `${items.size} items found. Left out: ${stats.noLabel} without an English label, ` +
      `${stats.excludedType} of an excluded type, ` +
      `${stats.noAcronym} without an acronym-like short name, ` +
      `${stats.noName} with no full name besides the acronym.`,
  );
  console.log(`Kept ${stats.dissolved} dissolved organizations.`);
  console.log(
    `Wrote ${rows.length} entries with ${names} names (${ambiguous.size} ambiguous names dropped), ` +
      `${Math.round(Buffer.byteLength(text) / 1024)} KB, to ${OUTPUT}`,
  );
}

await main();
