import { assert } from "chai";
import { config } from "../../package.json";
import type { DataApi } from "../../src/data";
import {
  applyOrganizationAcronym,
  getLibraryAcronyms,
} from "../../src/ui/libraryAcronyms";
import type { AcronymListSection } from "../../src/ui/prefsAcronymList";

/**
 * The settings pane: its data functions, called with the running plugin's
 * data layer, and the real pane opened in Zotero's settings window.
 */

const PANE_ID = `${config.addonRef}-prefpane`;
const ROOT_ID = `zotero-prefpane-${config.addonRef}`;

function dataApi(): DataApi {
  const data = (Zotero as any)[config.addonInstance].api.data as DataApi;
  assert.isOk(data, "data layer is running");
  return data;
}

async function waitFor<T>(
  check: () => T | undefined | null | false,
  what: string,
  timeout = 15000,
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

describe("settings pane", function () {
  this.timeout(90000);

  const created: number[] = [];
  let libraryID: number;
  let ORG: string;
  let CONFLICT: string;

  async function createItem(
    name: string,
    extra = "",
    deleted = false,
  ): Promise<Zotero.Item> {
    const item = new Zotero.Item("report");
    item.setField("title", `Pane item ${created.length}`);
    item.setCreators([{ name, creatorType: "author" }] as any);
    if (extra) {
      item.setField("extra", extra);
    }
    item.deleted = deleted;
    await item.saveTx();
    created.push(item.id);
    return item;
  }

  before(async function () {
    await Zotero.Schema.schemaUpdatePromise;
    libraryID = Zotero.Libraries.userLibraryID;
    const suffix = Zotero.Utilities.randomString(8);
    ORG = `Pane Organization ${suffix}`;
    CONFLICT = `Pane Conflict ${suffix}`;
    await dataApi().index.ready;
  });

  after(async function () {
    await Zotero.Items.erase(created);
  });

  describe("library data", function () {
    it("lists organizations, counts and conflicts", async function () {
      await createItem(ORG, line(ORG, "PO"));
      await createItem(ORG, line(ORG, "PO"));
      await createItem(ORG);
      await createItem(ORG, "", true);
      await createItem(CONFLICT, line(CONFLICT, "PC"));
      await createItem(CONFLICT, line(CONFLICT, "PC"));
      await createItem(CONFLICT, line(CONFLICT, "P.C."));

      const state = await getLibraryAcronyms(dataApi(), libraryID);
      assert.equal(state.libraryID, libraryID);
      assert.isTrue(state.editable);
      const org = state.organizations.find((row) => row.organization === ORG);
      assert.deepInclude(org, {
        acronym: "PO",
        itemsWithAcronym: 2,
        itemsWithoutAcronym: 1,
      });
      assert.lengthOf(org!.acronyms, 1);

      const conflict = state.conflicts.find(
        (row) => row.organization === CONFLICT,
      );
      assert.isOk(conflict);
      assert.deepEqual(
        conflict!.acronyms.map((a) => [a.acronym, a.itemIDs.length]),
        [
          ["PC", 2],
          ["P.C.", 1],
        ],
      );
      assert.notInclude(
        state.conflicts.map((row) => row.organization),
        ORG,
      );
    });

    it("refuses to apply an acronym nobody uses", async function () {
      let error: unknown;
      try {
        await applyOrganizationAcronym(dataApi(), libraryID, `${ORG} none`);
      } catch (e) {
        error = e;
      }
      assert.match((error as Error)?.message, /has no acronym/);
    });
  });

  describe("pane", function () {
    let win: Window | null = null;

    afterEach(function () {
      win?.close();
      win = null;
    });

    async function openPane(): Promise<AcronymListSection> {
      win = Zotero.Utilities.Internal.openPreferences(PANE_ID) as Window;
      const prefsWin = win;
      const root = await waitFor(
        () => prefsWin.document?.getElementById(ROOT_ID),
        "pane root",
      );
      const section = await waitFor(
        () => (root as any).zotacronymAcronymList as AcronymListSection,
        "acronym list section",
      );
      await waitFor(() => section.state, "pane data");
      await section.ready;
      return section;
    }

    it("lists organizations and conflicts, and applies an acronym", async function () {
      const missing = await createItem(ORG);
      const section = await openPane();
      const doc = win!.document;
      await section.refresh();

      // Table
      const names = section.state!.organizations.map((r) => r.organization);
      assert.include(names, ORG);
      assert.include(names, CONFLICT);
      const table = doc.getElementById(`${config.addonRef}-organizations`)!;
      await waitFor(
        () => table.textContent?.includes(CONFLICT),
        "conflict row in table",
      );
      assert.isFalse(
        (doc.getElementById(`${ROOT_ID}-table-box`) as any).hidden,
      );

      // Conflicts
      const conflicts = doc.getElementById(`${ROOT_ID}-conflicts`) as any;
      assert.isFalse(conflicts.hidden);
      const conflictText = await waitFor(
        () =>
          [...doc.querySelectorAll(`.${config.addonRef}-conflict`)]
            .map((e) => e.textContent ?? "")
            .find((text) => text.includes(CONFLICT)),
        "conflict line",
      );
      assert.include(conflictText, "PC");
      assert.include(conflictText, "P.C.");
      assert.include(conflictText, "2 items");
      assert.notInclude(conflicts.textContent, ORG);

      // Apply, from the pane's own button handler
      const button = doc.getElementById(`${ROOT_ID}-apply`) as any;
      section.selectOrganization(ORG);
      const row = section.state!.organizations.find(
        (r) => r.organization === ORG,
      )!;
      assert.isAtLeast(row.itemsWithoutAcronym, 2);
      await waitFor(
        () => button.getAttribute("disabled") !== "true",
        "enabled apply button",
      );
      await doc.l10n!.translateFragment(button);
      assert.include(
        button.label,
        `to ${row.itemsWithoutAcronym} items without an acronym`,
      );

      const count = await section.applySelected();
      assert.equal(count, row.itemsWithoutAcronym);
      assert.equal(missing.getField("extra"), line(ORG, "PO"));

      const status = doc.getElementById(`${ROOT_ID}-status`) as any;
      assert.isFalse(status.hidden);
      await doc.l10n!.translateFragment(status);
      assert.include(status.textContent, `to ${count} items by`);

      await section.ready;
      const after = section.state!.organizations.find(
        (r) => r.organization === ORG,
      )!;
      assert.equal(after.itemsWithoutAcronym, 0);
      await waitFor(
        () => button.getAttribute("disabled") === "true",
        "disabled apply button",
      );
    });

    it("is usable from the keyboard, with accessible names", async function () {
      await createItem(ORG, line(ORG, "PO"));
      await createItem(ORG);
      const section = await openPane();
      const doc = win!.document;
      await section.refresh();
      const service = (Components.classes as any)[
        "@mozilla.org/accessibilityService;1"
      ].getService(Components.interfaces.nsIAccessibilityService);
      const accessible = (element: Element) =>
        waitFor(() => service.getAccessibleFor(element), "accessible object");

      // The default-for-new-documents checkbox.
      const checkbox = doc.getElementById(`${ROOT_ID}-default-enabled`)!;
      const checkboxInfo = await accessible(checkbox);
      assert.equal(
        checkboxInfo.name,
        "Use acronyms for organization authors in new documents",
      );
      await waitFor(() => checkboxInfo.description, "checkbox description");
      assert.include(checkboxInfo.description, "document preferences");

      // The table: a focusable grid with a name and a description.
      const grid = doc.getElementById(
        `${config.addonRef}-organizations-table`,
      )!;
      assert.equal(grid.getAttribute("role"), "grid");
      assert.equal(grid.getAttribute("tabindex"), "0");
      const gridInfo = await accessible(grid);
      assert.equal(gridInfo.name, "Organizations with acronyms");
      await waitFor(() => gridInfo.description, "grid description");
      assert.include(
        gridInfo.description,
        "Organizations that have an acronym",
      );

      // Home and the arrow keys move the selection, which updates the
      // button.
      (grid as any).focus();
      const button = doc.getElementById(`${ROOT_ID}-apply`) as any;
      const rows = section.state!.organizations;
      assert.isAtLeast(rows.length, 2);
      const selected = () => (section as any).selected as string | null;
      const press = (key: string) =>
        grid.dispatchEvent(
          new (win as any).KeyboardEvent("keydown", { key, bubbles: true }),
        );
      press("Home");
      await waitFor(
        () => selected() === rows[0].organization,
        `Home selects the first row (selected: ${selected()})`,
      );
      press("ArrowDown");
      await waitFor(
        () => selected() === rows[1].organization,
        `ArrowDown selects the second row (selected: ${selected()})`,
      );
      await waitFor(
        () => button.getAttribute("data-l10n-id")?.endsWith("library-apply"),
        "the button names the selected organization's acronym",
      );
      await doc.l10n!.translateFragment(button);
      assert.include(
        button.label,
        rows[1].itemsWithoutAcronym ? `“${rows[1].acronym}”` : "All items",
      );

      // Tab goes from the table to the button, once it is enabled.
      section.selectOrganization(ORG);
      await waitFor(
        () => button.getAttribute("disabled") !== "true",
        "enabled apply button",
      );
      const fm = Services.focus;
      const next = fm.moveFocus(win!, grid, fm.MOVEFOCUS_FORWARD, 0);
      assert.strictEqual(next, button);
      const buttonInfo = await accessible(button);
      assert.equal(service.getStringRole(buttonInfo.role), "pushbutton");
      assert.equal(buttonInfo.name, button.label);
    });

    it("keeps the default-for-new-documents checkbox", async function () {
      await openPane();
      const checkbox = win!.document.getElementById(
        `${ROOT_ID}-default-enabled`,
      ) as any;
      assert.isOk(checkbox);
      assert.equal(
        checkbox.getAttribute("preference"),
        `${config.prefsPrefix}.defaultEnabled`,
      );
    });
  });
});
