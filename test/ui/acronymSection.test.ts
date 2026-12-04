import { assert } from "chai";
import { config } from "../../package.json";
import type { DataApi } from "../../src/data";

/**
 * The item pane's "Author Acronyms" section. This test bundle has its own
 * copy of any module it imports, so plugin state is reached through
 * Zotero.ZotAcronym, Zotero.ItemPaneManager and the section element.
 */

type SectionOption = {
  paneID: string;
  pluginID: string;
  header: { l10nID: string; icon: string };
  sidenav: { l10nID: string; icon: string };
  onInit(props: object): void;
  onDestroy(props: object): void;
  onItemChange(props: object): void;
  onRender(props: object): void;
};

type SaveResult = { saved: boolean; count?: number; error?: Error };

type TestHooks = {
  item: Zotero.Item | undefined;
  saving: Promise<SaveResult>;
  suggesting: Promise<void>;
  save(organization: string, value: string): Promise<SaveResult>;
};

const HTML_NS = "http://www.w3.org/1999/xhtml";

function dataApi(): DataApi {
  const data = (Zotero as any)[config.addonInstance].api.data as DataApi;
  assert.isOk(data, "data layer is running");
  return data;
}

function sectionOption(): SectionOption {
  const manager = Zotero.ItemPaneManager as any;
  const option = (manager.customSectionData.options as SectionOption[]).find(
    (candidate) => candidate.pluginID === config.addonID,
  );
  assert.isOk(option, "section is registered");
  return option!;
}

/** Fluent wraps arguments in direction isolation marks. */
function plain(text: string | null | undefined): string {
  return (text ?? "").replace(/[⁨⁩]/g, "");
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

describe("author acronyms section", function () {
  this.timeout(60000);

  const created: number[] = [];
  let ORG: string;
  let OTHER: string;
  let THIRD: string;
  const win = () => Zotero.getMainWindow();

  async function createItem(
    creators: object[],
    extra = "",
  ): Promise<Zotero.Item> {
    const item = new Zotero.Item("report");
    item.setField("title", `Section item ${created.length}`);
    item.setCreators(creators as any);
    if (extra) {
      item.setField("extra", extra);
    }
    await item.saveTx();
    created.push(item.id);
    return item;
  }

  const org = (name: string) => ({ name, creatorType: "author" });
  const person = {
    firstName: "Jane",
    lastName: "Smith",
    creatorType: "author",
  };
  const editor = (name: string) => ({ name, creatorType: "editor" });

  /** The section element in the library tab's item pane. */
  function sectionElement(): HTMLElement | null {
    const paneID = sectionOption().paneID;
    return win().document.querySelector(
      `#zotero-item-pane item-pane-custom-section[data-pane="${win().CSS.escape(paneID)}"]`,
    );
  }

  function body(): HTMLElement {
    const section = sectionElement();
    assert.isOk(section, "section element exists");
    return section!.querySelector('[data-type="body"]') as HTMLElement;
  }

  function hooks(): TestHooks {
    return (body() as any).zotacronymSection as TestHooks;
  }

  function rows(): HTMLElement[] {
    return [...body().querySelectorAll(".zotacronym-acronym-row")] as any;
  }

  function field(organization: string): any {
    const row = rows().find((r) => r.dataset.organization === organization);
    assert.isOk(row, `row for ${organization}`);
    return row!.querySelector("editable-text");
  }

  function rowSummary() {
    return rows().map((row) => ({
      label: row.querySelector(".zotacronym-organization")?.textContent,
      value: (row.querySelector("editable-text") as any).value as string,
    }));
  }

  /** Select an item and wait until the section shows it. */
  async function show(item: Zotero.Item, visible = true): Promise<void> {
    await win().ZoteroPane.selectItem(item.id);
    await waitFor(
      () => {
        const section = sectionElement();
        if (!section || hooks()?.item?.id !== item.id) {
          return false;
        }
        return visible ? !section.hidden && rows().length > 0 : section.hidden;
      },
      `section ${visible ? "shown" : "hidden"} for item ${item.id}`,
    );
  }

  /** Type into a field and press a key, as a user would. */
  async function type(organization: string, value: string, key = "Enter") {
    const target = field(organization);
    // Zotero's fields ignore focus changes while their window is inactive.
    win().focus();
    await waitFor(
      () => Services.focus.activeWindow === win(),
      "active main window",
    );
    target.focus();
    await waitFor(() => target.focused, "focused field");
    const input = target.querySelector("input") as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
    );
    await waitFor(() => !target.focused, "field left");
    return hooks().saving;
  }

  before(async function () {
    await Zotero.Schema.schemaUpdatePromise;
    const suffix = Zotero.Utilities.randomString(8);
    ORG = `Section Organization ${suffix}`;
    OTHER = `Section Other ${suffix}`;
    THIRD = `Section Third ${suffix}`;
    const zp = win().ZoteroPane;
    await zp.collectionsView.selectLibrary(Zotero.Libraries.userLibraryID);
  });

  after(async function () {
    await Zotero.Items.erase(created);
  });

  it("is registered with the Author Acronyms header and icons", async function () {
    const option = sectionOption();
    assert.equal(option.header.l10nID, "zotacronym-item-pane-section-header");
    assert.equal(option.sidenav.l10nID, "zotacronym-item-pane-section-sidenav");
    assert.match(option.header.icon, /\/icons\/section-16\.svg$/);
    assert.match(option.header.darkIcon, /\/icons\/section-16-dark\.svg$/);
    assert.match(option.sidenav.icon, /\/icons\/section-20\.svg$/);
    assert.match(option.sidenav.darkIcon, /\/icons\/section-20-dark\.svg$/);

    const item = await createItem([org(ORG)], line(ORG, "SO"));
    await show(item);
    const head = sectionElement()!.querySelector("collapsible-section")!;
    await waitFor(
      () => head.getAttribute("label") === "Author Acronyms",
      "header label",
    );
    const button = win().document.querySelector(
      `item-pane-sidenav .btn[data-pane="${win().CSS.escape(option.paneID)}"]`,
    ) as HTMLElement | null;
    assert.isOk(button, "sidenav button");
    await waitFor(
      () => button!.getAttribute("tooltiptext") === "Author Acronyms",
      "sidenav tooltip",
    );
  });

  it("is hidden for items without organizations, notes and attachments", async function () {
    const withPerson = await createItem([person]);
    const note = new Zotero.Item("note");
    note.setNote("A note");
    await note.saveTx();
    created.push(note.id);
    const attachment = await Zotero.Attachments.linkFromURL({
      url: "https://example.com/report",
      title: "Link",
    });
    created.push(attachment.id);

    const option = sectionOption();
    const enabled = (item: Zotero.Item) => {
      let result: boolean | undefined;
      option.onItemChange({
        body: win().document.createElementNS(HTML_NS, "div"),
        item,
        tabType: "library",
        editable: true,
        setEnabled: (value: boolean) => (result = value),
      });
      return result;
    };
    assert.isFalse(enabled(withPerson));
    assert.isFalse(enabled(note));
    assert.isFalse(enabled(attachment));
    assert.isTrue(enabled(await createItem([person, org(ORG)])));

    await show(withPerson, false);
  });

  it("lists each organization once, in creator order, by name", async function () {
    const item = await createItem(
      [org(OTHER), person, org(ORG), editor(THIRD), org(OTHER)],
      `${line(ORG, "SO")}\n${line(THIRD, "ST")}`,
    );
    await show(item);
    assert.deepEqual(rowSummary(), [
      { label: OTHER, value: "" },
      { label: ORG, value: "SO" },
      { label: THIRD, value: "ST" },
    ]);
    // People get no line.
    assert.notInclude(body().textContent, "Smith");
    for (const name of [OTHER, ORG, THIRD]) {
      const input = field(name).querySelector("input") as HTMLInputElement;
      assert.equal(
        plain(input.getAttribute("aria-label")),
        `Acronym for ${name}`,
      );
    }
    // Fields with an acronym have the usual placeholder, the empty one a
    // suggestion.
    await hooks().suggesting;
    for (const name of [ORG, THIRD]) {
      assert.equal(
        field(name).querySelector("input").placeholder,
        "Add acronym…",
      );
      assert.isFalse(field(name).hasAttribute("suggested"));
    }
    assert.isTrue(field(OTHER).hasAttribute("suggested"));
    // The collapsed header names the acronyms.
    const head = sectionElement()!.querySelector("collapsible-section") as any;
    assert.equal(head.summary, "SO, ST");
  });

  it("saves the acronym for the organization that was edited", async function () {
    const item = await createItem(
      [org(ORG), person, org(OTHER)],
      "DOI: 10.1/x",
    );
    await show(item);

    let result = await type(OTHER, " OO ");
    assert.isTrue(result.saved);
    assert.equal(item.getField("extra"), `DOI: 10.1/x\n${line(OTHER, "OO")}`);
    assert.equal(field(OTHER).value, "OO");
    assert.equal(field(ORG).value, "");

    result = await type(ORG, "SO");
    assert.isTrue(result.saved);
    assert.equal(
      item.getField("extra"),
      `DOI: 10.1/x\n${line(OTHER, "OO")}\n${line(ORG, "SO")}`,
    );

    // Leaving a field unchanged saves nothing.
    assert.isFalse((await type(ORG, "SO")).saved);
  });

  it("removes only the cleared organization's line", async function () {
    const stray = `${ORG} former`;
    const item = await createItem(
      [org(ORG), org(OTHER)],
      `${line(ORG, "SO")}\n${line(stray, "F")}\n${line(OTHER, "OO")}`,
    );
    await show(item);
    assert.isTrue((await type(ORG, "")).saved);
    assert.equal(
      item.getField("extra"),
      `${line(stray, "F")}\n${line(OTHER, "OO")}`,
    );
    assert.equal(field(ORG).value, "");
    assert.equal(field(OTHER).value, "OO");
  });

  it("refuses an acronym with = and shows the stored one again", async function () {
    const item = await createItem([org(ORG), org(OTHER)], line(ORG, "SO"));
    await show(item);
    const result = await type(ORG, "S=O");
    assert.isFalse(result.saved);
    assert.match(result.error?.message ?? "", /must not contain/);
    assert.equal(item.getField("extra"), line(ORG, "SO"));
    assert.equal(field(ORG).value, "SO");

    const viaHook = await hooks().save(OTHER, "A\nB");
    assert.isFalse(viaHook.saved);
    assert.match(viaHook.error?.message ?? "", /must not contain/);
    assert.equal(item.getField("extra"), line(ORG, "SO"));
    assert.equal(field(OTHER).value, "");
  });

  it("restores the stored value on Escape", async function () {
    const item = await createItem([org(ORG)], line(ORG, "SO"));
    await show(item);
    const result = await type(ORG, "XX", "Escape");
    assert.isFalse(result.saved);
    assert.equal(field(ORG).value, "SO");
    assert.equal(item.getField("extra"), line(ORG, "SO"));
  });

  it("is read-only when the pane or the item is not editable", async function () {
    const item = await createItem([org(ORG)], line(ORG, "SO"));
    const option = sectionOption();
    const doc = win().document;

    function render(editable: boolean) {
      const fakeBody = doc.createElementNS(HTML_NS, "div") as HTMLElement;
      const container = doc.createElementNS(HTML_NS, "div");
      container.className = "zotacronym-acronyms";
      fakeBody.append(container);
      doc.documentElement.append(fakeBody);
      const props = {
        paneID: option.paneID,
        doc,
        body: fakeBody,
        item,
        tabType: "library",
        editable,
        setEnabled: () => {},
        setSectionSummary: () => {},
        setL10nArgs: () => {},
        setSectionButtonStatus: () => {},
        refresh: async () => {},
      };
      option.onInit(props);
      option.onItemChange(props);
      option.onRender(props);
      const text = fakeBody.querySelector("editable-text") as any;
      const state = {
        readOnly: text.readOnly as boolean,
        inputReadOnly: (text.querySelector("input") as HTMLInputElement)
          .readOnly,
        placeholder: text.placeholder as string,
        value: text.value as string,
      };
      option.onDestroy(props);
      fakeBody.remove();
      return state;
    }

    assert.deepInclude(render(true), { readOnly: false, value: "SO" });
    assert.deepEqual(render(false), {
      readOnly: true,
      inputReadOnly: true,
      placeholder: "",
      value: "SO",
    });
    (item as any).isEditable = () => false;
    try {
      assert.include(render(true), { readOnly: true });
    } finally {
      delete (item as any).isEditable;
    }
  });

  it("follows edits of the shown item", async function () {
    const item = await createItem([person]);
    await show(item, false);

    // An organization author is added.
    item.setCreators([person, org(ORG)] as any);
    await item.saveTx();
    await waitFor(
      () => !sectionElement()!.hidden && rows().length === 1,
      "section shown after the edit",
    );
    assert.deepEqual(rowSummary(), [{ label: ORG, value: "" }]);

    // Extra is edited somewhere else.
    item.setField("extra", line(ORG, "SO"));
    await item.saveTx();
    await waitFor(() => field(ORG).value === "SO", "acronym from Extra");

    // A second organization is added before the first.
    item.setCreators([org(OTHER), person, org(ORG)] as any);
    await item.saveTx();
    await waitFor(() => rows().length === 2, "second row");
    assert.deepEqual(rowSummary(), [
      { label: OTHER, value: "" },
      { label: ORG, value: "SO" },
    ]);

    // The organizations are removed again.
    item.setCreators([person] as any);
    await item.saveTx();
    await waitFor(() => sectionElement()!.hidden, "section hidden again");
  });

  /** The suggestion state of a field, once suggestions are shown. */
  async function suggestion(organization: string) {
    await hooks().suggesting;
    const target = field(organization);
    const input = target.querySelector("input") as HTMLInputElement;
    return {
      value: target.value as string,
      suggested: target.hasAttribute("suggested") as boolean,
      placeholder: input.placeholder,
      description: plain(input.getAttribute("aria-description")),
    };
  }

  /** A fresh organization name, so other tests' acronyms do not count. */
  function freshName(words: string): string {
    return `${words} ${Zotero.Utilities.randomString(6, "abcdefghijklmnopqrstuvwxyz")}`;
  }

  it("suggests the acronym used elsewhere in the library without writing it", async function () {
    const name = freshName("Library Suggestion Board");
    await createItem([org(name)], line(name, "LSB-X"));
    const item = await createItem([org(name)]);
    await dataApi().index.flush();
    await show(item);
    assert.deepEqual(await suggestion(name), {
      value: "",
      suggested: true,
      placeholder: "LSB-X",
      description:
        "Suggested acronym: LSB-X, used on other items in this library. Press Enter to use it.",
    });
    assert.deepEqual(rowSummary(), [{ label: name, value: "" }]);
    assert.equal(item.getField("extra"), "");
    // The collapsed header shows only saved acronyms.
    const head = sectionElement()!.querySelector("collapsible-section") as any;
    assert.equal(head.summary, "");
  });

  it("suggests initials when the library has no acronym", async function () {
    const name = freshName("Generated Suggestion Board");
    const item = await createItem([org(name)]);
    await show(item);
    const expected = `GSB${name.slice(-6, -5).toUpperCase()}`;
    assert.deepEqual(await suggestion(name), {
      value: "",
      suggested: true,
      placeholder: expected,
      description: `Suggested acronym: ${expected}, made from the initials of the name. Press Enter to use it.`,
    });
    assert.equal(item.getField("extra"), "");
  });

  it("has no suggestion for a one-word name", async function () {
    const name = `Reuters${Zotero.Utilities.randomString(6, "abcdefghijklmnopqrstuvwxyz")}`;
    const item = await createItem([org(name)]);
    await show(item);
    assert.deepEqual(await suggestion(name), {
      value: "",
      suggested: false,
      placeholder: "Add acronym…",
      description: "",
    });
  });

  it("uses the suggestion on Enter, for every item by the organization", async function () {
    const name = freshName("Accepted Suggestion Board");
    const first = await createItem([org(name)], line(name, "ASB"));
    const second = await createItem([org(name), person], "DOI: 10.1/s");
    const item = await createItem([org(name)]);
    await dataApi().index.flush();
    await show(item);
    assert.equal((await suggestion(name)).placeholder, "ASB");

    const result = await type(name, "");
    assert.deepInclude(result, { saved: true, count: 2 });
    assert.equal(item.getField("extra"), line(name, "ASB"));
    assert.equal(second.getField("extra"), `DOI: 10.1/s\n${line(name, "ASB")}`);
    assert.equal(first.getField("extra"), line(name, "ASB"));
    assert.equal(field(name).value, "ASB");
    await waitFor(
      () => !field(name).hasAttribute("suggested"),
      "no suggestion",
    );
  });

  it("uses a generated suggestion on Enter", async function () {
    const name = freshName("Initials Accepted Board");
    const item = await createItem([org(name)]);
    await show(item);
    const expected = (await suggestion(name)).placeholder;
    assert.match(expected, /^IAB/);
    assert.isTrue((await type(name, "")).saved);
    assert.equal(item.getField("extra"), line(name, expected));
  });

  it("writes nothing when a suggested field is left with Escape or a click", async function () {
    const name = freshName("Ignored Suggestion Board");
    await createItem([org(name)], line(name, "ISB"));
    const item = await createItem([org(name)]);
    await dataApi().index.flush();
    await show(item);
    assert.equal((await suggestion(name)).placeholder, "ISB");

    assert.isFalse((await type(name, "", "Escape")).saved);
    assert.equal(item.getField("extra"), "");

    // Leaving the field another way, as Tab or a click elsewhere would.
    const target = field(name);
    win().focus();
    target.focus();
    await waitFor(() => target.focused, "focused field");
    target.blur();
    assert.isFalse((await hooks().saving).saved);
    assert.equal(item.getField("extra"), "");
    assert.isTrue(field(name).hasAttribute("suggested"));
  });

  it("writes an edited acronym to every item by the organization", async function () {
    const name = freshName("Edited Everywhere Board");
    const other = freshName("Untouched Board");
    const same = await createItem([org(name)], line(name, "EEB"));
    const different = await createItem(
      [org(name), org(other)],
      `${line(name, "E.E.B.")}\n${line(other, "UB")}`,
    );
    const bare = await createItem([org(name)]);
    const trashed = await createItem([org(name)], line(name, "EEB"));
    await Zotero.Items.trashTx([trashed.id]);
    await show(same);

    const progress = Zotero.ProgressWindow;
    const messages: string[] = [];
    (Zotero as any).ProgressWindow = function () {
      return {
        changeHeadline: (text: string) => messages.push(text),
        addDescription: (text: string) => messages.push(plain(text)),
        show() {},
        startCloseTimer() {},
      };
    };
    try {
      let result = await type(name, "NEW");
      assert.deepInclude(result, { saved: true, count: 3 });
      assert.equal(same.getField("extra"), line(name, "NEW"));
      assert.equal(
        different.getField("extra"),
        `${line(name, "NEW")}\n${line(other, "UB")}`,
      );
      assert.equal(bare.getField("extra"), line(name, "NEW"));
      assert.equal(trashed.getField("extra"), line(name, "EEB"));
      assert.deepEqual(messages, [
        "Author acronym saved",
        `NEW saved for 3 items by ${name}`,
      ]);

      // Clearing removes it from all of them.
      messages.length = 0;
      result = await type(name, "");
      assert.deepInclude(result, { saved: true, count: 3 });
      assert.equal(same.getField("extra"), "");
      assert.equal(different.getField("extra"), line(other, "UB"));
      assert.equal(bare.getField("extra"), "");
      assert.deepEqual(messages, [
        "Author acronym saved",
        `Acronym removed from 3 items by ${name}`,
      ]);
    } finally {
      (Zotero as any).ProgressWindow = progress;
    }
    // After clearing, the field suggests initials again.
    await waitFor(
      () => field(name).hasAttribute("suggested"),
      "suggestion after clearing",
    );
  });

  it("settles a conflict when Enter is pressed on an unchanged acronym", async function () {
    const name = freshName("Conflict Settled Board");
    const item = await createItem([org(name)], line(name, "CSB"));
    const other = await createItem([org(name)], line(name, "C.S.B."));
    await dataApi().index.flush();
    await show(item);
    const result = await type(name, "CSB");
    assert.deepInclude(result, { saved: true, count: 1 });
    assert.equal(other.getField("extra"), line(name, "CSB"));
    // Without a conflict, Enter on an unchanged acronym does nothing.
    assert.isFalse((await type(name, "CSB")).saved);
  });
});
