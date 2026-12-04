import { assert } from "chai";
import { config } from "../../package.json";
import type { DataApi } from "../../src/data";

/**
 * The item pane row, through the hooks the plugin registered with Zotero.
 * This test bundle has its own copy of any module it imports, so plugin
 * state is reached through Zotero.ZotAcronym and Zotero.ItemPaneManager.
 */

type RowOption = {
  rowID: string;
  pluginID: string;
  position?: string;
  editable?: boolean;
  label: { l10nID: string };
};

function dataApi(): DataApi {
  const data = (Zotero as any)[config.addonInstance].api.data as DataApi;
  assert.isOk(data, "data layer is running");
  return data;
}

function rowOption(): RowOption | undefined {
  const manager = Zotero.ItemPaneManager as any;
  return (manager.customInfoRowData.options as RowOption[]).find(
    (option) => option.pluginID === config.addonID,
  );
}

function hook(type: "onGetData" | "onSetData" | "onItemChange") {
  const option = rowOption();
  assert.isOk(option, "row is registered");
  const fn = (Zotero.ItemPaneManager as any).getInfoRowHook(
    option!.rowID,
    type,
  );
  assert.isFunction(fn);
  return { rowID: option!.rowID, fn };
}

function getData(item: Zotero.Item): string {
  const { rowID, fn } = hook("onGetData");
  return fn({ rowID, item, tabType: "library", editable: true });
}

async function setData(
  item: Zotero.Item,
  value: string,
): Promise<{ saved: boolean; error?: Error }> {
  const { rowID, fn } = hook("onSetData");
  return fn({ rowID, item, tabType: "library", editable: true, value });
}

function itemChange(item: Zotero.Item, editable = true) {
  const { rowID, fn } = hook("onItemChange");
  const result: { enabled?: boolean; editable?: boolean } = {};
  fn({
    rowID,
    item,
    tabType: "library",
    editable,
    setEnabled: (enabled: boolean) => (result.enabled = enabled),
    setEditable: (value: boolean) => (result.editable = value),
  });
  return result;
}

async function waitFor<T>(
  check: () => T | undefined | null | false,
  what: string,
  timeout = 10000,
): Promise<T> {
  const start = Date.now();
  for (;;) {
    const value = check();
    if (value) {
      return value;
    }
    if (Date.now() - start > timeout) {
      throw new Error(`Timed out waiting for ${what}`);
    }
    await Zotero.Promise.delay(50);
  }
}

const line = (name: string, acronym: string) =>
  `Author Acronym: ${name} = ${acronym}`;

describe("item pane row", function () {
  this.timeout(60000);

  const created: number[] = [];
  let ORG: string;
  let OTHER: string;

  async function createItem(
    creators: object[],
    extra = "",
  ): Promise<Zotero.Item> {
    const item = new Zotero.Item("report");
    item.setField("title", `Row item ${created.length}`);
    item.setCreators(creators as any);
    if (extra) {
      item.setField("extra", extra);
    }
    await item.saveTx();
    created.push(item.id);
    return item;
  }

  const org = (name: string) => ({ name, creatorType: "author" });
  const person = { firstName: "Jane", lastName: "Doe", creatorType: "author" };

  before(async function () {
    await Zotero.Schema.schemaUpdatePromise;
    const suffix = Zotero.Utilities.randomString(8);
    ORG = `Row Organization ${suffix}`;
    OTHER = `Row Other ${suffix}`;
  });

  after(async function () {
    await Zotero.Items.erase(created);
  });

  it("is registered after the creators, editable, with a label", function () {
    const option = rowOption();
    assert.isOk(option);
    assert.equal(option!.position, "afterCreators");
    assert.isTrue(option!.editable);
    assert.equal(option!.label.l10nID, "zotacronym-item-pane-acronym-label");
  });

  it("is shown only for regular items with an organization author", async function () {
    const withOrg = await createItem([person, org(ORG)]);
    const withPerson = await createItem([person]);
    const note = new Zotero.Item("note");
    note.setNote("A note");
    await note.saveTx();
    created.push(note.id);

    assert.isTrue(itemChange(withOrg).enabled);
    assert.isFalse(itemChange(withPerson).enabled);
    assert.isFalse(itemChange(note).enabled);
    assert.equal(getData(withPerson), "");
  });

  it("is read-only when the item or pane is not editable", async function () {
    const item = await createItem([org(ORG)]);
    assert.isTrue(itemChange(item).editable);
    assert.isFalse(itemChange(item, false).editable);
    (item as any).isEditable = () => false;
    try {
      assert.isFalse(itemChange(item).editable);
    } finally {
      delete (item as any).isEditable;
    }
  });

  it("saves and removes the Extra line for one organization", async function () {
    const item = await createItem([org(ORG)], "DOI: 10.1/row");
    assert.equal(getData(item), "");

    assert.isTrue((await setData(item, " RO ")).saved);
    assert.equal(item.getField("extra"), `DOI: 10.1/row\n${line(ORG, "RO")}`);
    assert.equal(getData(item), "RO");

    // The same value again saves nothing.
    assert.isFalse((await setData(item, "RO")).saved);

    assert.isTrue((await setData(item, "")).saved);
    assert.equal(item.getField("extra"), "DOI: 10.1/row");
    assert.equal(getData(item), "");
  });

  it("round-trips several organizations", async function () {
    const item = await createItem([org(ORG), person, org(OTHER)]);
    const text = `${ORG} = RO; ${OTHER} = OO`;
    assert.isTrue((await setData(item, `${OTHER} = OO;${ORG}=RO`)).saved);
    assert.equal(getData(item), text);
    assert.deepEqual(
      [...dataApi().getItemAcronyms(item)].sort(),
      [
        [ORG, "RO"],
        [OTHER, "OO"],
      ].sort(),
    );

    // Leaving an organization out removes its line only.
    assert.isTrue((await setData(item, `${OTHER} = OO`)).saved);
    assert.equal(item.getField("extra"), line(OTHER, "OO"));
    assert.equal(getData(item), `${OTHER} = OO`);

    assert.isTrue((await setData(item, "")).saved);
    assert.equal(item.getField("extra"), "");
  });

  it("keeps lines for organizations that are not creators", async function () {
    const stray = `${ORG} former`;
    const item = await createItem([org(ORG)], line(stray, "F"));
    assert.isTrue((await setData(item, "RO")).saved);
    assert.equal(
      item.getField("extra"),
      `${line(stray, "F")}\n${line(ORG, "RO")}`,
    );
    assert.equal(getData(item), "RO");
  });

  it("changes nothing for text it cannot read", async function () {
    const item = await createItem([org(ORG), org(OTHER)], line(ORG, "RO"));
    const bare = await setData(item, "XX");
    assert.isFalse(bare.saved);
    assert.match(bare.error?.message ?? "", /several organizations/);

    const unknown = await setData(item, `${ORG} = R2; Nobody = NB`);
    assert.isFalse(unknown.saved);
    assert.match(unknown.error?.message ?? "", /Nobody is not an organization/);
    assert.equal(item.getField("extra"), line(ORG, "RO"));
  });

  it("does not fill in an acronym known elsewhere in the library", async function () {
    await createItem([org(OTHER)], line(OTHER, "OO"));
    const item = await createItem([org(OTHER)]);
    await dataApi().index.flush();
    assert.equal(getData(item), "");
    assert.equal(item.getField("extra"), "");
  });

  it("appears in the item pane under the creators", async function () {
    const win = Zotero.getMainWindow();
    const item = await createItem([org(ORG)], line(ORG, "RO"));
    const plain = await createItem([person]);
    const option = rowOption()!;
    const selector = `#zotero-item-pane .meta-row[data-custom-row-id="${win.CSS.escape(option.rowID)}"]`;

    await win.ZoteroPane.selectItem(item.id);
    const row = await waitFor(() => {
      const found = win.document.querySelector(selector) as HTMLElement | null;
      const value = found?.querySelector(".value") as any;
      return found && !found.hidden && value?.value === "RO" && found;
    }, "acronym row with RO");
    // The row comes right after the creator rows.
    const creators = win.document.querySelectorAll(
      "#zotero-item-pane [fieldname^='creator-']",
    );
    assert.isAbove(creators.length, 0);
    const lastCreator = creators[creators.length - 1];
    assert.isTrue(
      Boolean(
        lastCreator.compareDocumentPosition(row) &
        Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    );
    assert.isNull(
      row.nextElementSibling?.querySelector("[fieldname^='creator-']") ?? null,
    );
    const label = row.querySelector(".meta-label label") as Element;
    await waitFor(() => label.textContent === "Author acronym", "row label");

    await win.ZoteroPane.selectItem(plain.id);
    await waitFor(
      () => (win.document.querySelector(selector) as HTMLElement)?.hidden,
      "hidden row",
    );
  });

  it("appears when an organization author is added to the shown item", async function () {
    const win = Zotero.getMainWindow();
    const item = await createItem([person]);
    const option = rowOption()!;
    const selector = `#zotero-item-pane .meta-row[data-custom-row-id="${win.CSS.escape(option.rowID)}"]`;
    await win.ZoteroPane.selectItem(item.id);
    await waitFor(
      () => (win.document.querySelector(selector) as HTMLElement)?.hidden,
      "hidden row",
    );
    item.setCreators([person, org(ORG)] as any);
    await item.saveTx();
    await waitFor(() => {
      const row = win.document.querySelector(selector) as HTMLElement;
      return row && !row.hidden;
    }, "row shown after the edit");
  });
});
