/**
 * The "Acronyms in My Library" part of the settings pane: a table of the
 * organizations that have an acronym, their conflicts, and the action that
 * adds an organization's acronym to its items that have none.
 *
 * Loaded from preferences.xhtml through `hooks.onPrefsEvent`, the way the
 * plugin template does it. The data comes from `libraryAcronyms.ts`; this
 * file only builds the DOM. Uses Zotero's own table widget (the one in
 * the Cite pane), XUL buttons and descriptions, and Fluent for every
 * string.
 */

import { VirtualizedTableHelper } from "zotero-plugin-toolkit";
import { config } from "../../package.json";
import type { DataApi } from "../data";
import type { FluentMessageId } from "../../typings/i10n";
import { getLocaleID } from "../utils/locale";
import {
  applyOrganizationAcronym,
  getLibraryAcronyms,
  type LibraryAcronyms,
  type OrganizationRow,
} from "./libraryAcronyms";

const PREFIX = `zotero-prefpane-${config.addonRef}`;
const ROOT_ID = PREFIX;
const TABLE_CONTAINER_ID = `${config.addonRef}-organizations`;
const TABLE_ID = `${config.addonRef}-organizations-table`;
/** Wait this long after an item change before reading the library again. */
const REFRESH_DELAY = 500;

/** Property on the pane's root element holding its section, for tests. */
export const SECTION_PROPERTY = "zotacronymAcronymList";

/** Set up the section when the settings pane loads. */
export function onPrefsPaneLoad(win: Window): void {
  const root = win.document.getElementById(ROOT_ID);
  if (!root || (root as any)[SECTION_PROPERTY]) {
    return;
  }
  const data = addon.api.data;
  if (!data) {
    return;
  }
  const section = new AcronymListSection(
    win,
    root,
    data,
    Zotero.Libraries.userLibraryID,
  );
  (root as any)[SECTION_PROPERTY] = section;
  void section.init();
}

export class AcronymListSection {
  /** The last data shown. */
  state: LibraryAcronyms | null = null;
  /** Resolves when the latest refresh has been shown. */
  ready: Promise<void> = Promise.resolve();

  private doc: Document;
  private table: VirtualizedTableHelper | null = null;
  private selected: string | null = null;
  private refreshTimer: ReturnType<typeof setTimeout> | null = null;
  private observerID: string | null = null;
  private generation = 0;
  private busy = false;
  private destroyed = false;

  constructor(
    private win: Window,
    private root: Element,
    private data: DataApi,
    readonly libraryID: number,
  ) {
    this.doc = win.document;
  }

  async init(): Promise<void> {
    this.element("apply").addEventListener("command", () => {
      // Failures are shown in the status line.
      this.applySelected().catch(() => {});
    });
    this.root.addEventListener("showing", () => this.scheduleRefresh(0));
    this.root.addEventListener("unload", () => this.destroy());
    this.win.addEventListener("unload", () => this.destroy(), { once: true });
    this.observerID = Zotero.Notifier.registerObserver(
      {
        notify: (_event: string, type: string) => {
          if (type === "item") {
            this.scheduleRefresh(REFRESH_DELAY);
          }
        },
      },
      ["item"],
      `${config.addonRef}-prefs`,
    );
    await this.createTable();
    await this.refresh();
  }

  /** Stop listening for changes. */
  destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    if (this.refreshTimer) {
      clearTimeout(this.refreshTimer);
    }
    if (this.observerID) {
      Zotero.Notifier.unregisterObserver(this.observerID);
      this.observerID = null;
    }
    delete (this.root as any)[SECTION_PROPERTY];
  }

  /** Read the library again and show the result. */
  refresh(): Promise<void> {
    const generation = ++this.generation;
    this.ready = (async () => {
      try {
        const state = await getLibraryAcronyms(this.data, this.libraryID);
        // A newer refresh has started, or the window closed.
        if (generation !== this.generation || this.destroyed) {
          return;
        }
        this.state = state;
        await this.render();
      } catch (e) {
        Zotero.logError(e as Error);
      }
    })();
    return this.ready;
  }

  /** Select the row of an organization, or clear the selection. */
  selectOrganization(organization: string | null): void {
    this.selected = organization;
    const index = this.selectedIndex();
    if (index >= 0) {
      this.table?.treeInstance?.selection.select(index);
    } else {
      this.table?.treeInstance?.selection.clearSelection();
    }
    void this.updateApplyButton();
  }

  /**
   * Add the selected organization's acronym to its items without one, then
   * report how many items changed.
   *
   * @returns the number of items changed
   */
  async applySelected(): Promise<number> {
    const row = this.selectedRow();
    if (!row || this.busy || !this.state?.editable) {
      return 0;
    }
    this.busy = true;
    const button = this.element("apply");
    button.setAttribute("disabled", "true");
    try {
      const { acronym, count } = await applyOrganizationAcronym(
        this.data,
        this.libraryID,
        row.organization,
      );
      this.setStatus("pref-library-applied", {
        acronym,
        count,
        organization: row.organization,
      });
      return count;
    } catch (e) {
      Zotero.logError(e as Error);
      this.setStatus("pref-library-apply-failed", {
        message: (e as Error).message,
      });
      throw e;
    } finally {
      this.busy = false;
      await this.refresh();
    }
  }

  private async createTable(): Promise<void> {
    const [organization, acronym, withAcronym, withoutAcronym, label] =
      await this.doc.l10n!.formatValues(
        [
          "pref-library-column-organization",
          "pref-library-column-acronym",
          "pref-library-column-with",
          "pref-library-column-without",
          "pref-library-table-label",
        ].map((id) => ({ id: getLocaleID(id as FluentMessageId) })),
      );
    const table = new VirtualizedTableHelper(this.win)
      .setContainerId(TABLE_CONTAINER_ID)
      .setProp({
        id: TABLE_ID,
        label: label ?? "",
        columns: [
          { dataKey: "organization", label: organization ?? "", flex: 3 },
          { dataKey: "acronym", label: acronym ?? "", flex: 2 },
          { dataKey: "with", label: withAcronym ?? "", flex: 1 },
          { dataKey: "without", label: withoutAcronym ?? "", flex: 1 },
        ],
        showHeader: true,
        multiSelect: false,
        staticColumns: true,
        disableFontSizeScaling: true,
      })
      .setProp("getRowCount", () => this.state?.organizations.length ?? 0)
      .setProp("getRowData", (index: number) => {
        const row = this.state?.organizations[index];
        return {
          organization: row?.organization ?? "",
          acronym: row ? row.acronyms.map((a) => a.acronym).join(" / ") : "",
          with: row ? String(row.itemsWithAcronym) : "",
          without: row ? String(row.itemsWithoutAcronym) : "",
        };
      })
      .setProp("onSelectionChange", (selection: any) => {
        const index = selection.selected.has(selection.focused)
          ? selection.focused
          : [...selection.selected][0];
        this.selected =
          this.state?.organizations[index as number]?.organization ?? null;
        void this.updateApplyButton();
      });
    this.table = table;
    await new Promise<void>((resolve) => {
      table.render(-1, () => resolve(), ((e: unknown) => {
        Zotero.logError(e as Error);
        resolve();
      }) as any);
    });
    // The table's accessible name comes from its label; its description is
    // the paragraph above it, which explains the columns.
    this.doc
      .getElementById(TABLE_ID)
      ?.setAttribute("aria-describedby", `${PREFIX}-library-description`);
  }

  private async render(): Promise<void> {
    const state = this.state;
    if (!state) {
      return;
    }
    this.doc.l10n!.setAttributes(
      this.element("library-title"),
      getLocaleID("pref-library-title"),
      { library: state.libraryName },
    );
    const empty = !state.organizations.length;
    this.element("table-box").hidden = empty;
    this.element("actions").hidden = empty;
    this.element("empty").hidden = !empty;

    if (this.selectedIndex() < 0) {
      this.selected = null;
    }
    this.table?.render(this.selectedIndex());
    await this.renderConflicts(state.conflicts);
    await this.updateApplyButton();
  }

  private async renderConflicts(conflicts: OrganizationRow[]): Promise<void> {
    const list = this.element("conflict-list");
    const lines = await Promise.all(
      conflicts.map((row) => this.formatConflict(row)),
    );
    const items = lines.map((text) => {
      const line = this.doc.createXULElement("description");
      line.classList.add(`${config.addonRef}-conflict`);
      line.textContent = text;
      return line;
    });
    list.replaceChildren(...items);
    this.element("conflicts").hidden = !conflicts.length;
  }

  private async formatConflict(row: OrganizationRow): Promise<string> {
    const l10n = this.doc.l10n!;
    const usages = await l10n.formatValues(
      row.acronyms.map((usage) => ({
        id: getLocaleID("pref-conflict-usage"),
        args: { acronym: usage.acronym, count: usage.itemIDs.length },
      })),
    );
    const list = new Intl.ListFormat(Zotero.locale, {
      style: "long",
      type: "conjunction",
    }).format(usages.map((usage) => usage ?? ""));
    return (
      (await l10n.formatValue(getLocaleID("pref-conflict-line"), {
        organization: row.organization,
        usages: list,
      })) ?? ""
    );
  }

  private async updateApplyButton(): Promise<void> {
    const button = this.element("apply");
    const row = this.selectedRow();
    if (!row) {
      this.doc.l10n!.setAttributes(
        button,
        getLocaleID("pref-library-apply-select"),
      );
      button.setAttribute("disabled", "true");
      return;
    }
    this.doc.l10n!.setAttributes(button, getLocaleID("pref-library-apply"), {
      acronym: row.acronym,
      count: row.itemsWithoutAcronym,
    });
    const enabled =
      !this.busy && !!this.state?.editable && row.itemsWithoutAcronym > 0;
    if (enabled) {
      button.removeAttribute("disabled");
    } else {
      button.setAttribute("disabled", "true");
    }
  }

  private setStatus(id: FluentMessageId, args: Record<string, unknown>) {
    const status = this.element("status");
    this.doc.l10n!.setAttributes(status, getLocaleID(id), args as any);
    status.hidden = false;
  }

  private scheduleRefresh(delay: number): void {
    if (this.destroyed) {
      return;
    }
    if (this.refreshTimer) {
      clearTimeout(this.refreshTimer);
    }
    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = null;
      void this.refresh();
    }, delay);
  }

  private selectedRow(): OrganizationRow | undefined {
    return this.state?.organizations[this.selectedIndex()];
  }

  private selectedIndex(): number {
    if (!this.selected || !this.state) {
      return -1;
    }
    return this.state.organizations.findIndex(
      (row) => row.organization === this.selected,
    );
  }

  private element(name: string): Element & { hidden: boolean } {
    const element = this.doc.getElementById(`${PREFIX}-${name}`);
    if (!element) {
      throw new Error(`Settings pane element ${name} is missing`);
    }
    return element as Element & { hidden: boolean };
  }
}
