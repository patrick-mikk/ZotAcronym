import { assert } from "chai";
import { IntegrationHarness } from "../helpers/dummyDocument";
import {
  APA,
  DOC_PREF,
  OFF,
  ON,
  Z,
  createItem,
  engineApi,
  organization,
  person,
} from "../helpers/fixtures";

/**
 * Speed with a large document, setting on versus off.
 *
 * The default run uses a modest document and checks the work the plugin
 * does per command (how often the engine's processor state is rebuilt and
 * how many items are read), plus a generous time limit that should never
 * flake. Set ZOTACRONYM_BENCH=1 in the environment to run the full
 * benchmark: 500 citations of about 150 items, with timings logged.
 */

const BENCH = !!Services.env.get("ZOTACRONYM_BENCH");

const SIZE = BENCH
  ? { citations: 500, organizations: 10, perOrganization: 5, people: 100 }
  : { citations: 120, organizations: 4, perOrganization: 4, people: 24 };

/** Log a line to the test runner's output. */
function log(message: string) {
  const runnerDebug = (globalThis as any).debug;
  if (typeof runnerDebug === "function") {
    runnerDebug(message);
  }
  Zotero.debug(`ZotAcronym benchmark: ${message}`);
}

async function time(fn: () => Promise<unknown>): Promise<number> {
  const start = performance.now();
  await fn();
  return performance.now() - start;
}

const median = (values: number[]) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

describe("engine performance", function () {
  this.timeout(BENCH ? 1800000 : 300000);

  const harness = new IntegrationHarness();
  let organizationItems: Zotero.Item[] = [];
  let personItems: Zotero.Item[] = [];
  /** An organization item first cited late in the document. */
  let lateIntroducer: Zotero.Item;

  before(async function () {
    await Zotero.Schema.schemaUpdatePromise;
    await Zotero.Styles.init();
    const suffix = Zotero.Utilities.randomString(6);
    organizationItems = [];
    personItems = [];
    await Zotero.DB.executeTransaction(async () => {
      for (let o = 0; o < SIZE.organizations; o++) {
        const name = `Benchmark Organization ${o} ${suffix}`;
        for (let i = 0; i < SIZE.perOrganization; i++) {
          const item = new Zotero.Item("report");
          item.setField("title", `Organization report ${o}.${i}`);
          item.setField("date", String(2000 + i));
          item.setCreators([organization(name)] as any);
          item.setField("extra", `Author Acronym: ${name} = BO${o}`);
          await item.save();
          organizationItems.push(item);
        }
      }
      for (let p = 0; p < SIZE.people; p++) {
        const item = new Zotero.Item("book");
        item.setField("title", `Book ${p}`);
        item.setField("date", String(1990 + (p % 30)));
        item.setCreators([person(`First${p}`, `Last${p % 60}`)] as any);
        await item.save();
        personItems.push(item);
      }
    });
    lateIntroducer = await createItem(
      "report",
      "Late introducer",
      [organization(`Late Organization ${suffix}`)],
      "2024",
      `Author Acronym: Late Organization ${suffix} = LATE`,
    );
    harness.install();
  });

  after(async function () {
    harness.uninstall();
    await Zotero.Items.erase([
      ...organizationItems.map((item) => item.id),
      ...personItems.map((item) => item.id),
      lateIntroducer.id,
    ]);
  });

  /**
   * A deterministic sequence of citations: about a third of the cited
   * items are by organizations, and every seventh citation cites several
   * items.
   */
  function citations(): Zotero.Item[][] {
    const all = [...organizationItems, ...personItems];
    const result: Zotero.Item[][] = [];
    let seed = 1;
    const next = () => {
      seed = (seed * 48271) % 2147483647;
      return seed;
    };
    for (let c = 0; c < SIZE.citations; c++) {
      const count = c % 7 === 0 ? 2 + (next() % 2) : 1;
      const cited = new Set<Zotero.Item>();
      while (cited.size < count) {
        cited.add(all[next() % all.length]);
      }
      result.push([...cited]);
    }
    // The late introducer is cited once near the end.
    result[result.length - 2] = [lateIntroducer];
    return result;
  }

  /**
   * Build the document quickly in delayed mode, then switch to automatic
   * updates, as a user with a long document might.
   */
  async function buildDocument(id: string, prefs: Record<string, string>) {
    await harness.createDocument(id, APA, {
      ...prefs,
      delayCitationUpdates: true,
    } as any);
    for (const items of citations()) {
      await harness.cite(id, items);
    }
    await harness.exec("addEditBibliography", id);
    const { doc } = harness.applications[id];
    const data = new Z.Integration.DocumentData(doc.data);
    data.prefs.delayCitationUpdates = false;
    data.prefs.dontAskDelayCitationUpdates = true;
    doc.data = data.serialize();
    harness.forgetSession(id);
  }

  /** Count restoreProcessorState calls and item reads during `fn`. */
  async function counting(fn: () => Promise<unknown>) {
    const Session = Z.Integration.Session.prototype;
    const restore = Session.restoreProcessorState;
    const counts = { rebuilds: 0, itemReads: 0 };
    Session.restoreProcessorState = function (this: any, ...args: any[]) {
      counts.rebuilds++;
      return restore.apply(this, args);
    };
    const System = Z.Cite.System.prototype;
    const retrieveItem = System.retrieveItem;
    System.retrieveItem = function (this: any, ...args: any[]) {
      counts.itemReads++;
      return retrieveItem.apply(this, args);
    };
    try {
      const ms = await time(fn);
      return { ms, ...counts };
    } finally {
      Session.restoreProcessorState = restore;
      System.retrieveItem = retrieveItem;
    }
  }

  type Run = Awaited<ReturnType<typeof counting>>;
  type Setting = "on" | "off";

  it("measures a large document with the setting on and off", async function () {
    const ids: Record<Setting, string> = {
      off: `${this.test!.fullTitle()} off`,
      on: `${this.test!.fullTitle()} on`,
    };
    await buildDocument(ids.off, OFF);
    await buildDocument(ids.on, ON);

    const runs: Record<Setting, Record<string, Run[]>> = { off: {}, on: {} };
    const rounds = BENCH ? 3 : 1;
    /**
     * Run a step on both documents, alternating which goes first, so that
     * drift during the run (memory, caches) does not favour either.
     */
    async function measure(
      step: string,
      round: number,
      fn: (id: string) => Promise<unknown>,
    ) {
      const order: Setting[] = round % 2 ? ["on", "off"] : ["off", "on"];
      for (const name of order) {
        (runs[name][step] ??= []).push(await counting(() => fn(ids[name])));
      }
    }

    // Opening the document: a new session and a full refresh.
    await measure("refresh", 0, (id) => harness.exec("refresh", id));
    for (let round = 0; round < rounds; round++) {
      // Refresh again in the same session.
      await measure("secondRefresh", round, (id) =>
        harness.exec("refresh", id),
      );
    }
    for (let round = 0; round < rounds + 1; round++) {
      await measure("insertStart", round, (id) =>
        harness.cite(id, [lateIntroducer], 0),
      );
      await measure("insertEnd", round, (id) =>
        harness.cite(id, [organizationItems[round]]),
      );
    }

    for (const name of ["off", "on"] as const) {
      const id = ids[name];
      assert.deepEqual(harness.alerts(id), [], name);
      assert.equal(harness.storedPrefs(id)[DOC_PREF], name);
      const texts = harness.texts(id);
      if (name === "on") {
        // The insertion at the start took over the introduction.
        assert.match(texts[0], /^\(Late Organization \S+ \[LATE\], 2024\)$/);
        assert.include(texts.slice(1, -1).join("\n"), "(LATE, 2024)");
        const state = engineApi().getDocumentState(harness.sessionID(id));
        assert.include(state.introducers, String(lateIntroducer.id));
      } else {
        assert.notInclude(texts.join("\n"), "LATE");
      }
    }

    // Turning the setting on in Document Preferences.
    harness.docPrefs = {
      style: APA,
      locale: "en-US",
      fieldType: "Field",
      automaticJournalAbbreviations: false,
      useEndnotes: 0,
      [DOC_PREF]: "on",
    };
    runs.off.turnOn = [
      await counting(() => harness.exec("setDocPrefs", ids.off)),
    ];
    assert.match(harness.texts(ids.off)[0], /\[LATE\], 2024\)$/);
    assert.deepEqual(harness.alerts(ids.off), []);

    for (const name of ["off", "on"] as const) {
      for (const [step, list] of Object.entries(runs[name])) {
        const run = {
          ...list[list.length - 1],
          ms: median(list.map((r) => r.ms)),
        };
        results[name][step] = run;
        log(
          `${SIZE.citations} citations, setting ${name}, ${step}: ` +
            `${Math.round(run.ms)} ms (runs: ${list.map((r) => Math.round(r.ms)).join(", ")}), ` +
            `${run.rebuilds} processor rebuilds, ${run.itemReads} item reads`,
        );
      }
    }
  });

  const results: Record<Setting, Record<string, Run>> = { on: {}, off: {} };

  it("keeps the per-command overhead of the setting small", function () {
    if (!results.on.refresh || !results.off.refresh) this.skip();
    for (const step of ["refresh", "secondRefresh"]) {
      // Zotero itself rebuilds once per refresh; the plugin adds none.
      assert.equal(
        results.on[step].rebuilds,
        results.off[step].rebuilds,
        `${step} rebuilds`,
      );
    }
    for (const step of ["insertStart", "insertEnd"]) {
      assert.equal(results.on[step].rebuilds, 0, `${step} rebuilds`);
      assert.equal(results.off[step].rebuilds, 0, `${step} rebuilds`);
      // Items whose data has not changed are not read again.
      assert.isBelow(
        results.on[step].itemReads,
        results.off[step].itemReads + 20,
        `${step} item reads`,
      );
    }
    // Switching the engine in Document Preferences rebuilds once, like any
    // other change there that makes Zotero rebuild.
    assert.equal(results.off.turnOn.rebuilds, 1, "turnOn rebuilds");
    // Generous limits that only catch a gross regression such as
    // quadratic work: time with the setting on stays within a small
    // multiple of time with it off.
    for (const step of [
      "refresh",
      "secondRefresh",
      "insertStart",
      "insertEnd",
    ]) {
      const on = results.on[step].ms;
      const off = results.off[step].ms;
      log(`${step}: on/off = ${(on / off).toFixed(2)}`);
      assert.isBelow(on, off * 4 + 2000, step);
    }
  });
});
